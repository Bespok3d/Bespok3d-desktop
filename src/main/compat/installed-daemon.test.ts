// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { existsSync, readFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { beforeEach, describe, it, expect, vi } from 'vitest'
import type { AdapterRun } from '../adapters/adapter-run'
import type { SshSession } from '../ssh'

vi.mock('../adapter-sandbox', () => import('../adapters/adapter-run.test.helpers'))
vi.mock('../ssh', () => import('../adapters/adapter-run.test.helpers'))
vi.mock('../store/system-package', () => ({ openSystemPackage: vi.fn() }))
vi.mock('./kept-daemon', () => ({ refreshKeptDaemon: vi.fn() }))

import { installedDaemonVersion, keepingNewerInstalledDaemon } from './installed-daemon'
import { openSystemPackage } from '../store/system-package'
import type { BundledPackage } from '../store/bundled-package'
import { refreshKeptDaemon } from './kept-daemon'
import { fakeSessions, resetAdapterRunFakes } from '../adapters/adapter-run.test.helpers'
import { openFakeRun, printerFileSays } from '../adapters/fake-run.test.helpers'

const PRINTER_BESPOK3D_ROOT = '/opt/bespok3d-example'
const FIXTURE_DAEMON_VERSION_FILE = '/opt/acme/b3d/var/lib/daemon/version.py'
const DAEMON_VERSION_SOURCE = fileURLToPath(new URL('../../../../daemon/version.py', import.meta.url))

beforeEach(() => {
  resetAdapterRunFakes()
  vi.mocked(refreshKeptDaemon).mockClear()
  vi.mocked(openSystemPackage).mockClear()
})

function printerWhoseVersionFileSays(versionFileText: string): SshSession {
  return { exec: vi.fn().mockResolvedValue(versionFileText) } as unknown as SshSession
}

describe('the daemon the printer has on its disk', () => {
  it('is the version its version file names', async () => {
    var printer = printerWhoseVersionFileSays('# header\nDAEMON_VERSION = "0.14.1"\nMIN_JINNI_VERSION = "0.1.10"\n')

    await expect(installedDaemonVersion(printer, PRINTER_BESPOK3D_ROOT)).resolves.toBe('0.14.1')
  })

  it('is read under the bespok3d folder the printer\'s adapter names, quoted for the shell', async () => {
    var printer = printerWhoseVersionFileSays('')

    await installedDaemonVersion(printer, PRINTER_BESPOK3D_ROOT)

    expect(printer.exec).toHaveBeenCalledWith(expect.stringContaining("'/opt/bespok3d-example/var/lib/daemon/version.py'"))
  })

  it('is read past a trailing comment, single quotes and a Windows line end', async () => {
    var printer = printerWhoseVersionFileSays("DAEMON_VERSION = '0.14.1'  # released\r\n")

    await expect(installedDaemonVersion(printer, PRINTER_BESPOK3D_ROOT)).resolves.toBe('0.14.1')
  })

  it('is none when the printer has no daemon files', async () => {
    await expect(installedDaemonVersion(printerWhoseVersionFileSays(''), PRINTER_BESPOK3D_ROOT)).resolves.toBeNull()
  })

  it.skipIf(!existsSync(DAEMON_VERSION_SOURCE))('is still read from the version file the daemon ships', async () => {
    var printer = printerWhoseVersionFileSays(readFileSync(DAEMON_VERSION_SOURCE, 'utf-8'))

    await expect(installedDaemonVersion(printer, PRINTER_BESPOK3D_ROOT)).resolves.toMatch(/^\d+\.\d+\.\d+/)
  })
})

function deployLands(deployingVersion: string): void {
  vi.mocked(openSystemPackage).mockResolvedValue({ version: deployingVersion } as BundledPackage)
}

async function runDeployOn(installedVersionFileText: string, onProgress = vi.fn(), run?: AdapterRun): Promise<ReturnType<typeof vi.fn>> {
  var deployRun = vi.fn()
  var deployStep = keepingNewerInstalledDaemon({ id: 'deploy-daemon', label: 'Deploy', detail: '', run: deployRun }, run ?? await openFakeRun([]))

  printerFileSays(FIXTURE_DAEMON_VERSION_FILE, installedVersionFileText)
  await deployStep.run(onProgress)

  return deployRun
}

describe('the daemon deploy of an enrollment', () => {
  it('keeps a daemon newer than the one it would land, which is this app\'s own copy when the download fails', async () => {
    var onProgress = vi.fn()
    deployLands('0.14.0')

    expect(await runDeployOn('DAEMON_VERSION = "0.14.1"\n', onProgress)).not.toHaveBeenCalled()
    expect(onProgress).toHaveBeenCalledWith(expect.stringContaining('0.14.1'))
  })

  it('still brings the jinni and the packages of the daemon it keeps up to date', async () => {
    var onProgress = vi.fn()
    var run = await openFakeRun([])
    deployLands('0.14.0')

    await runDeployOn('DAEMON_VERSION = "0.14.1"\n', onProgress, run)

    expect(refreshKeptDaemon).toHaveBeenCalledOnce()
    expect(refreshKeptDaemon).toHaveBeenCalledWith(run, onProgress)
  })

  it('reads the daemon on the disk under the bespok3d folder the adapter names, on the app\'s own session', async () => {
    await runDeployOn('')

    expect(fakeSessions[1].commands).toEqual([expect.stringContaining(`'${FIXTURE_DAEMON_VERSION_FILE}'`)])
    expect(fakeSessions[1].closed).toBe(true)
  })

  it('deploys on a printer with no daemon without opening the package first', async () => {
    expect(await runDeployOn('')).toHaveBeenCalledOnce()
    expect(openSystemPackage).not.toHaveBeenCalled()
  })

  it('moves the printer forward when the daemon it would land is newer', async () => {
    deployLands('0.15.0')

    expect(await runDeployOn('DAEMON_VERSION = "0.14.1"\n')).toHaveBeenCalledOnce()
  })

  it('finishes a deploy of that same daemon that was cut short, and brings nothing else up', async () => {
    deployLands('0.15.0')

    expect(await runDeployOn('DAEMON_VERSION = "0.15.0"\n')).toHaveBeenCalledOnce()
    expect(refreshKeptDaemon).not.toHaveBeenCalled()
  })
})

describe('an enrollment step', () => {
  it('is left as the adapter wrote it unless it deploys the daemon', async () => {
    var startStep = { id: 'start-daemon', label: 'Start', detail: '', run: vi.fn() }

    expect(keepingNewerInstalledDaemon(startStep, await openFakeRun([]))).toBe(startStep)
  })
})
