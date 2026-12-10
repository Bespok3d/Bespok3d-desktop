// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { connect } from '../../src/main/ssh'
import type { SshConnectOptions, SshSession } from '../../src/main/ssh'
import type { PrinterRecord } from '../../src/main/printers'
import type { ResolvedFixture } from '../../src/main/testkit/fixture'
import { fetchDaemonStatus } from '../../src/main/daemon-client/client'
import {
  adapterFixture, startDaemonDevice, stopContainer, waitForSsh, installDaemonFromPackages,
  applySkeleton, seedDeviceFiles, provisionDaemon, startDaemonProcess, stopDaemonProcess,
  daemonLog,
} from './fake-device'

// The daemon scenarios are written ONCE against this seam so they run against the Docker fake device
// and the real U1 test bot (select it with B3D_DEVICE_TARGET=real-u1) with no rewrite.
export interface DeviceTarget {
  prepare(): Promise<void>          // bring up a daemon-ready device
  session(): SshSession             // an open SSH session, for checks on the device's files
  daemonRecord(): PrinterRecord     // cert/token/host the real daemon-client needs
  stopDaemon(): Promise<void>       // clean daemon-down
  startDaemon(): Promise<void>      // bring the daemon back (the repair half)
  teardown(): Promise<void>
}

// The on-device layout both targets share: the workspace the adapter's enroll step builds, and the
// autostart script the adapter's deploy installs (and drives the daemon through afterwards).
const DEVICE_ADAPTER_ID = 'snapmaker-u1'
export const DEVICE_WORKSPACE = '/userdata/bespok3d'
const DEVICE_AUTOSTART = `${DEVICE_WORKSPACE}/etc/init.d/autostart/s10bespok3d-daemon`
// The tree the U1 adapter's create-workspace step lays down. The adapter runs only inside the app's
// sandbox, a real Electron window this Node harness cannot open, so the harness lays the same tree
// itself; workspace-tree.invitro.test.ts fails when the adapter's step and this copy drift apart.
export const WORKSPACE_TREE_DIRS = [
  'bin', 'sbin', 'etc/daemon', 'etc/init.d/autostart', 'etc/nginx/locations', 'home', 'root', 'run',
  'usr/local/plugins', 'var/db', 'var/lib', 'var/log',
]
export const WORKSPACE_SYSTEM_VERSION = '0.0.1'
export const DEVICE_RUNTIME_USER = 'lava'
const WORKSPACE_TREE_COMMAND = [
  `mkdir -p ${WORKSPACE_TREE_DIRS.map((workspaceDir) => `${DEVICE_WORKSPACE}/${workspaceDir}`).join(' ')}`,
  `([ -f ${DEVICE_WORKSPACE}/etc/version ] || printf '%s\\n' '${WORKSPACE_SYSTEM_VERSION}' > ${DEVICE_WORKSPACE}/etc/version)`,
  `chmod +t ${DEVICE_WORKSPACE}/run`,
  `chown -R ${DEVICE_RUNTIME_USER}:${DEVICE_RUNTIME_USER} ${DEVICE_WORKSPACE}`,
  `chmod -R 755 ${DEVICE_WORKSPACE}`,
].join(' && ')

function delay(ms: number): Promise<void> {
  return new Promise((done) => setTimeout(done, ms))
}

class DockerDevice implements DeviceTarget {
  private fixture: ResolvedFixture = adapterFixture(DEVICE_ADAPTER_ID)
  private container = ''
  private ssh: SshSession | null = null
  private cert = ''
  private token = ''

  constructor(private port: number) {}

  private async waitForDaemon(attemptsLeft: number): Promise<void> {
    try {
      await fetchDaemonStatus(this.daemonRecord())
    } catch (error) {
      if (attemptsLeft <= 0) throw new Error(`daemon did not come up. Log:\n${daemonLog(this.container)}`, { cause: error })
      await delay(500)

      return this.waitForDaemon(attemptsLeft - 1)
    }
  }

  async prepare(): Promise<void> {
    this.container = startDaemonDevice(this.port)
    this.ssh = await waitForSsh(this.fixture, this.port)
    // Lay down the adapter's firmware skeleton (real dirs like /oem + factory configs) so write-layer
    // checks run against real shapes, then the bespok3d tree the adapter's create-workspace step builds.
    await applySkeleton(this.ssh, this.fixture)
    seedDeviceFiles(this.container, this.fixture)
    await this.ssh.exec(WORKSPACE_TREE_COMMAND)
    // Lay the device's starting-state daemon down from the signed packages, including its real jinni
    // (without it the daemon falls back to GenericJinni and every op that reads PRINTER_CFG or
    // MOONRAKER_CFG KeyErrors into a 500).
    await installDaemonFromPackages(this.container, DEVICE_ADAPTER_ID)
    const provisioned = await provisionDaemon(this.ssh)
    this.cert = provisioned.cert
    this.token = provisioned.token
    await this.startDaemon()
  }

  session(): SshSession {
    if (!this.ssh) throw new Error('call prepare() before session()')

    return this.ssh
  }

  daemonRecord(): PrinterRecord {
    return { ip: '127.0.0.1', daemonCert: this.cert, daemonToken: this.token } as unknown as PrinterRecord
  }

  // Clean daemon-down whichever way the daemon is currently running: the fixture's own detached process
  // (prepare), and, once an adapter step has deployed it, the autostart script that owns the daemon
  // from then on. Both are addressed by pid, so neither depends on the port tooling the base
  // image lacks.
  async stopDaemon(): Promise<void> {
    stopDaemonProcess(this.container)
    await this.session().exec(`[ -x ${DEVICE_AUTOSTART} ] && ${DEVICE_AUTOSTART} stop; true`)
  }

  async startDaemon(): Promise<void> {
    startDaemonProcess(this.container)
    await this.waitForDaemon(40)
  }

  async teardown(): Promise<void> {
    this.ssh?.close()
    if (this.container) stopContainer(this.container)
  }
}

// The real U1 test bot ("junior"), already enrolled. The same suite, pointed at hardware on the LAN via
// B3D_HIL_HOST. Unlike the Docker device, the bot is already managed, so prepare() reads the daemon cert
// + a token straight off the device (server.crt + auth/acl.json) rather than provisioning them, and the
// daemon is driven through its installed autostart script. teardown() restores the overlay flag + daemon
// so a destructive run never strands the shared bot. See doc/testing.md "Hardware-in-the-loop".
function botConnectOptions(): SshConnectOptions {
  return {
    host: process.env.B3D_HIL_HOST ?? '192.0.2.109',
    port: Number(process.env.B3D_HIL_PORT ?? '22'),
    user: process.env.B3D_HIL_USER ?? 'root',
    password: process.env.B3D_HIL_PASSWORD ?? 'snapmaker',
  }
}

class RealU1Device implements DeviceTarget {
  private ssh: SshSession | null = null
  private cert = ''
  private token = ''

  private async waitForDaemon(attemptsLeft: number): Promise<void> {
    try {
      await fetchDaemonStatus(this.daemonRecord())
    } catch (statusError) {
      if (attemptsLeft <= 0) throw new Error(`bot daemon did not answer on ${botConnectOptions().host}`, { cause: statusError })
      await delay(1000)

      return this.waitForDaemon(attemptsLeft - 1)
    }
  }

  async prepare(): Promise<void> {
    this.ssh = await connect(botConnectOptions())
    this.cert = await this.ssh.getContent(`${DEVICE_WORKSPACE}/etc/daemon/server.crt`)
    const acl = JSON.parse(await this.ssh.getContent(`${DEVICE_WORKSPACE}/auth/acl.json`))
    const firstToken = acl.tokens?.[0]
    if (!firstToken) throw new Error(`no daemon token in ${DEVICE_WORKSPACE}/auth/acl.json; is the bot enrolled?`)
    this.token = firstToken
    await this.startDaemon()
  }

  session(): SshSession {
    if (!this.ssh) throw new Error('call prepare() before session()')

    return this.ssh
  }

  daemonRecord(): PrinterRecord {
    return { ip: botConnectOptions().host, daemonCert: this.cert, daemonToken: this.token } as unknown as PrinterRecord
  }

  async stopDaemon(): Promise<void> {
    await this.session().exec(`${DEVICE_AUTOSTART} stop`)
  }

  async startDaemon(): Promise<void> {
    await this.session().exec(`${DEVICE_AUTOSTART} start`)
    await this.waitForDaemon(40)
  }

  // Best-effort restore so a destructive run leaves the shared bot enrolled + persistent: re-touch the
  // overlay flag and bring the daemon back. Log (never swallow) a restore failure.
  private async restoreBot(): Promise<void> {
    try {
      await this.session().exec('touch /oem/.debug')
      await this.startDaemon()
    } catch (restoreError) {
      console.warn(`[hil] teardown could not restore the bot on ${botConnectOptions().host}: ${String(restoreError)}`)
    }
  }

  async teardown(): Promise<void> {
    if (!this.ssh) return
    await this.restoreBot()
    this.ssh.close()
  }
}

export function makeDeviceTarget(dockerPort: number): DeviceTarget {
  if (process.env.B3D_DEVICE_TARGET === 'real-u1') return new RealU1Device()

  return new DockerDevice(dockerPort)
}
