// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// After a reboot, polls until the printer answers SSH again. Past the WiFi hint it also asks mDNS
// for the printer's name, because the printer may come back on a new address. The same timings and
// messages as the U1 client's own reconnect, now run by the app so the client never holds the
// SSH credentials. Every printer that answers must show the job's board serial: an address can be
// taken by another device after a reboot, and every U1 shares the same name.
import type { SshSession } from '../ssh'

import { lostConnectionError } from './lost-connection'
import type { PrinterIdentity } from './printer-identity'

const POLL_INTERVAL_MS = 3_000
const WIFI_HINT_MS = 42_000
const GIVE_UP_MS = 300_000
const WIFI_HINT_TEXT = '⚠ Printer not back yet; toggle WiFi off and on again on your printer, then wait'
const GIVE_UP_TEXT = 'Printer did not reconnect; check WiFi and retry from this step'

export interface WaitBackDeps {
  connectAt: (ip: string) => Promise<SshSession>
  lookupAddress: (mdnsName: string) => Promise<string>
  readBoardSerial: (session: SshSession) => Promise<string | null>
  onProgress: (hint: string) => void
  sleep: (ms: number) => Promise<void>
  now: () => number
  // The job ended: stop polling instead of opening sessions nobody will close.
  isCancelled: () => boolean
}

interface PollState {
  ip: string
  // Where the job's printer was before the reboot: the fallback when a new address is not it.
  knownIp: string
  startedAt: number
  hintSent: boolean
}

type ConnectOutcome = SshSession | 'unreachable' | 'other-printer'

async function tryConnect(deps: WaitBackDeps, ip: string): Promise<SshSession | null> {
  try {
    return await deps.connectAt(ip)
  } catch {
    // Refused or timed out: the printer is still rebooting, so the next poll tries again.
    return null
  }
}

async function showsBoardSerial(deps: WaitBackDeps, session: SshSession, boardSerial: string | null): Promise<boolean> {
  if (boardSerial === null) return true
  try {
    return (await deps.readBoardSerial(session)) === boardSerial
  } catch {
    // A printer that cannot show its serial is not proven to be the job's printer.
    return false
  }
}

async function connectSamePrinter(deps: WaitBackDeps, identity: PrinterIdentity, ip: string): Promise<ConnectOutcome> {
  const session = await tryConnect(deps, ip)
  if (session === null) return 'unreachable'
  if (await showsBoardSerial(deps, session, identity.boardSerial)) return session
  session.close()

  return 'other-printer'
}

async function lookupByName(deps: WaitBackDeps, hostname: string): Promise<string | null> {
  try {
    return await deps.lookupAddress(`${hostname}.local`)
  } catch {
    // No mDNS answer yet: keep polling the address we have.
    return null
  }
}

// Without a board serial a printer found by name could be any U1, so the chase needs both.
async function chaseNewAddress(deps: WaitBackDeps, identity: PrinterIdentity, ip: string): Promise<string> {
  if (identity.hostname === null || identity.boardSerial === null) return ip
  const foundIp = await lookupByName(deps, identity.hostname)
  if (foundIp === null || foundIp === ip || deps.isCancelled()) return ip
  deps.onProgress(`Printer reconnected at new IP ${foundIp}; updating`)

  return foundIp
}

async function pollPrinter(deps: WaitBackDeps, identity: PrinterIdentity, state: PollState): Promise<SshSession> {
  if (deps.isCancelled()) throw lostConnectionError()
  if (deps.now() - state.startedAt >= GIVE_UP_MS) throw new Error(GIVE_UP_TEXT)
  await deps.sleep(POLL_INTERVAL_MS)
  const outcome = await connectSamePrinter(deps, identity, state.ip)
  if (typeof outcome !== 'string') return outcome
  const ip = outcome === 'other-printer' ? state.knownIp : state.ip
  if (state.hintSent || deps.now() - state.startedAt < WIFI_HINT_MS) return pollPrinter(deps, identity, { ...state, ip })
  if (deps.isCancelled()) throw lostConnectionError()
  deps.onProgress(WIFI_HINT_TEXT)
  const chasedIp = await chaseNewAddress(deps, identity, ip)

  return pollPrinter(deps, identity, { ...state, ip: chasedIp, hintSent: true })
}

export function waitForPrinter(deps: WaitBackDeps, ip: string, identity: PrinterIdentity): Promise<SshSession> {
  return pollPrinter(deps, identity, { ip, knownIp: ip, startedAt: deps.now(), hintSent: false })
}
