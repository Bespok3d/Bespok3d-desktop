// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { ipcMain } from 'electron'
import { randomBytes } from 'crypto'
import { hostname } from 'os'
import { loadPrinters, updatePrinter } from '../printers'
import { recordOrThrow } from '../daemon-client/status'
import { listKeys } from '../keys'
import { loadSettings, clientId } from '../settings'
import { requestAccess, fetchAccessClients, grantAccess, revokeAccess, isAccessGranted } from '../daemon-client/client'
import { getAdapter } from '../adapter-loader'
import { connect, shellQuote } from '../ssh'
import { DAEMON_PORT } from '../printers/ports'
import type { PrinterLogin } from '../printers/ssh-login'
import { runRequestAlone, runResetAlone } from './token-write-lock'

// This computer's identity for a printer's ACL: the GPG fingerprint when PGP is on, else a stable
// client id that works with no key (the kill-switch keeps the flow alive when PGP is off).
function clientIdentity(): { identity: string; publicKey?: string } {
  const pgpEnabled = loadSettings().pgpEnabled
  const key = pgpEnabled
    ? listKeys().find((entry) => entry.assignments.some((each) => each.purpose === 'printers') || entry.isDefault)
    : undefined

  return { identity: key?.fingerprint || clientId(), publicKey: key?.publicKey }
}

async function runRequestAccess(printerId: string, label: string, daemonPort: number): Promise<{ ok: boolean }> {
  const record = recordOrThrow(printerId)
  const { identity, publicKey } = clientIdentity()
  const token = randomBytes(32).toString('hex')
  const safeLabel = (label || hostname()).slice(0, 64)
  const result = await requestAccess({ ip: record.ip, port: daemonPort, label: safeLabel, identity, token, publicKey })
  updatePrinter(printerId, { daemonCert: result.cert, daemonToken: token, accessIdentity: identity, status: 'online' })

  return { ok: result.ok }
}

async function runAccessStatus(printerId: string, daemonPort: number): Promise<'pending' | 'granted'> {
  const record = loadPrinters().find((rec) => rec.id === printerId)
  if (!record || !record.daemonToken || !record.daemonCert) return 'pending'
  if (!(await isAccessGranted(record, daemonPort))) return 'pending'
  updatePrinter(printerId, { status: 'managed' })

  return 'granted'
}

// Re-seed the ACL to a single admin = this computer, bypassing the daemon over SSH so it works even
// when the ACL is broken. Recovers a printer whose access list locked everyone out.
async function runResetAccess(printerId: string, ip: string, login: PrinterLogin): Promise<void> {
  const record = recordOrThrow(printerId)
  const { identity } = clientIdentity()
  const token = randomBytes(32).toString('hex')
  const acl = {
    keys: [identity], roles: { [identity]: 'admin' }, labels: { [identity]: hostname() },
    tokens: [token], token_identity: { [token]: identity },
  }
  // Where the workspace is on this printer is the adapter's fact, and on some adapters it is only
  // known once logged in, so it is asked of the open session rather than read off a static value.
  const adapter = getAdapter(record.adapter)
  if (!adapter) throw new Error('adapter not found')
  const ssh = await connect({ ...login, host: ip })
  try {
    const bespok3d = await adapter.workspaceRoot(ssh)
    await ssh.exec(`mkdir -p ${shellQuote(`${bespok3d}/auth`)}`)
    await ssh.putContent(`${bespok3d}/auth/acl.json`, JSON.stringify(acl, null, 2))
    // Stored the moment the printer holds it, so a failure after this line cannot leave the old token here.
    updatePrinter(printerId, { daemonToken: token, accessIdentity: identity, status: 'managed' })
    // The list holds the bearer token, so it is readable by the printer's own account and nobody else.
    await ssh.exec(`chmod 600 ${shellQuote(`${bespok3d}/auth/acl.json`)}`)
    await ssh.exec(`rm -f ${shellQuote(`${bespok3d}/auth/pending.json`)}`)
  } finally {
    ssh.close()
  }
}

export function registerAccessHandlers(daemonPort = DAEMON_PORT): void {
  ipcMain.handle('access:request', (_ev, printerId: string, label: string) =>
    runRequestAlone(printerId, () => runRequestAccess(printerId, label, daemonPort)),
  )
  ipcMain.handle('access:status', (_ev, printerId: string) => runAccessStatus(printerId, daemonPort))
  ipcMain.handle('access:clients', (_ev, printerId: string) => fetchAccessClients(recordOrThrow(printerId)))
  ipcMain.handle('access:grant', (_ev, printerId: string, identity: string) => grantAccess(recordOrThrow(printerId), identity))
  ipcMain.handle('access:revoke', (_ev, printerId: string, identity: string) => revokeAccess(recordOrThrow(printerId), identity))
  ipcMain.handle('printer:reset-access', (_ev, printerId: string, ip: string, login: PrinterLogin) =>
    runResetAlone(printerId, () => runResetAccess(printerId, ip, login)),
  )
}
