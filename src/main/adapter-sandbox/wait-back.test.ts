// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest'

import type { SshSession } from '../ssh'

import { fakeSshSession, type FakeSshSession } from './fake-ssh-session'
import type { PrinterIdentity } from './printer-identity'
import { waitForPrinter, type WaitBackDeps } from './wait-back'

const OLD_IP = '192.0.2.10'
const NEW_IP = '192.0.2.20'
const JOB_SERIAL = 'bad89b49504e1566'
const OTHER_SERIAL = '0123456789abcdef'
const HINT_AFTER_MS = 42_000
const GIVE_UP_AFTER_MS = 300_000
const JOB_PRINTER: PrinterIdentity = { hostname: 'lava', boardSerial: JOB_SERIAL }
const NAME_ONLY: PrinterIdentity = { hostname: 'lava', boardSerial: null }

interface FakePrinters {
  answersAt: (ip: string, nowMs: number) => boolean
  serialAt?: (ip: string) => string
}

interface FakeWaitBack {
  deps: WaitBackDeps
  sessions: FakeSshSession[]
  clock: { nowMs: number }
}

function fakeConnect(printers: FakePrinters, clock: FakeWaitBack['clock'], sessions: FakeSshSession[]): (ip: string) => Promise<SshSession> {
  return async (ip) => {
    if (!printers.answersAt(ip, clock.nowMs)) throw new Error('connection refused')
    const session = fakeSshSession(ip)
    sessions.push(session)

    return session
  }
}

// Each sleep moves a virtual clock, so five minutes of polling run instantly.
function fakeWaitBack(printers: FakePrinters): FakeWaitBack {
  const serialAt = printers.serialAt ?? (() => JOB_SERIAL)
  const clock = { nowMs: 0 }
  const sessions: FakeSshSession[] = []
  const deps: WaitBackDeps = {
    connectAt: vi.fn(fakeConnect(printers, clock, sessions)),
    lookupAddress: vi.fn(async () => NEW_IP),
    readBoardSerial: vi.fn(async (session: SshSession) => serialAt(session.host)),
    onProgress: vi.fn(),
    sleep: vi.fn(async (ms: number) => {
      clock.nowMs += ms
    }),
    now: () => clock.nowMs,
    isCancelled: () => false,
  }

  return { deps, sessions, clock }
}

describe('wait for the printer to come back', () => {
  it('returns the first session the printer accepts', async () => {
    const { deps } = fakeWaitBack({ answersAt: (_ip, nowMs) => nowMs >= 9_000 })
    const session = await waitForPrinter(deps, OLD_IP, JOB_PRINTER)

    expect(session.host).toBe(OLD_IP)
    expect(deps.onProgress).not.toHaveBeenCalled()
  })

  it('past the WiFi hint, finds the printer by name on a new address', async () => {
    const { deps } = fakeWaitBack({ answersAt: (ip) => ip === NEW_IP })
    const session = await waitForPrinter(deps, OLD_IP, JOB_PRINTER)

    expect(session.host).toBe(NEW_IP)
    expect(deps.lookupAddress).toHaveBeenCalledWith('lava.local')
    expect(deps.onProgress).toHaveBeenCalledWith(expect.stringContaining('toggle WiFi'))
    expect(deps.onProgress).toHaveBeenCalledWith(`Printer reconnected at new IP ${NEW_IP}; updating`)
  })

  it('closes another printer found by name and goes back to the known address', async () => {
    const { deps, sessions } = fakeWaitBack({
      answersAt: (ip, nowMs) => ip === NEW_IP || nowMs > HINT_AFTER_MS + 9_000,
      serialAt: (ip) => (ip === NEW_IP ? OTHER_SERIAL : JOB_SERIAL),
    })
    const session = await waitForPrinter(deps, OLD_IP, JOB_PRINTER)

    expect(session.host).toBe(OLD_IP)
    expect(sessions.filter((opened) => opened.host === NEW_IP).every((opened) => opened.close.mock.calls.length === 1)).toBe(true)
  })
})

describe('wait for the printer: proving it is the same printer', () => {
  it('does not take a device on the known address that shows another board serial', async () => {
    const { deps, sessions } = fakeWaitBack({ answersAt: () => true, serialAt: () => OTHER_SERIAL })

    await expect(waitForPrinter(deps, OLD_IP, JOB_PRINTER)).rejects.toThrow('Printer did not reconnect')
    expect(sessions.every((opened) => opened.close.mock.calls.length === 1)).toBe(true)
  })

  it('does not take a printer whose board serial cannot be read', async () => {
    const { deps } = fakeWaitBack({ answersAt: () => true })
    deps.readBoardSerial = vi.fn(async () => {
      throw new Error('Reading the printer board serial timed out after 10 s')
    })

    await expect(waitForPrinter(deps, OLD_IP, JOB_PRINTER)).rejects.toThrow('Printer did not reconnect')
  })

  it('without a board serial, polls only the known address', async () => {
    const { deps } = fakeWaitBack({ answersAt: (_ip, nowMs) => nowMs > HINT_AFTER_MS + 6_000 })
    await waitForPrinter(deps, OLD_IP, NAME_ONLY)

    expect(deps.lookupAddress).not.toHaveBeenCalled()
    expect(deps.readBoardSerial).not.toHaveBeenCalled()
  })
})

describe('wait for the printer: giving up and stopping', () => {
  it('gives up after five minutes with the retry message', async () => {
    const { deps } = fakeWaitBack({ answersAt: () => false })

    await expect(waitForPrinter(deps, OLD_IP, JOB_PRINTER)).rejects.toThrow('Printer did not reconnect')
    expect(deps.now()).toBeGreaterThanOrEqual(GIVE_UP_AFTER_MS)
  })

  it('stops at once when the job has ended', async () => {
    const { deps } = fakeWaitBack({ answersAt: () => true })
    deps.isCancelled = () => true

    await expect(waitForPrinter(deps, OLD_IP, JOB_PRINTER)).rejects.toMatchObject({ code: 'ECONNRESET' })
    expect(deps.connectAt).not.toHaveBeenCalled()
  })

  it('shows no WiFi hint once the job has ended', async () => {
    const fake = fakeWaitBack({ answersAt: () => false })
    fake.deps.isCancelled = () => fake.clock.nowMs >= HINT_AFTER_MS

    await expect(waitForPrinter(fake.deps, OLD_IP, JOB_PRINTER)).rejects.toMatchObject({ code: 'ECONNRESET' })
    expect(fake.deps.onProgress).not.toHaveBeenCalled()
  })
})
