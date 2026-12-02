// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest'

import type { SshSession } from '../ssh'

import { fakeSshSession } from './fake-ssh-session'
import type { PrinterIdentity } from './printer-identity'
import { PrinterLink, type PrinterLinkDeps } from './printer-link'

const OLD_IP = '192.0.2.10'
const NEW_IP = '192.0.2.20'
const JOB_PRINTER: PrinterIdentity = { hostname: 'lava', boardSerial: 'bad89b49504e1566' }
const UNNAMED_PRINTER: PrinterIdentity = { hostname: null, boardSerial: null }

function linkDeps(connectAt: (ip: string) => Promise<SshSession>): PrinterLinkDeps {
  return {
    connectAt,
    lookupAddress: async () => NEW_IP,
    readBoardSerial: async () => JOB_PRINTER.boardSerial,
    onProgress: vi.fn(),
    sleep: async () => undefined,
    now: () => 0,
  }
}

// The printer answers only at its new address; each sleep moves a virtual clock past the WiFi hint,
// which is when the link looks the printer up by name.
function movedPrinterDeps(newSession: SshSession): PrinterLinkDeps {
  const clock = { nowMs: 0 }

  return {
    ...linkDeps(async (ip) => {
      if (ip !== NEW_IP) throw new Error('connection refused')

      return newSession
    }),
    sleep: async (ms) => {
      clock.nowMs += ms
    },
    now: () => clock.nowMs,
  }
}

describe('printer link: after a reboot', () => {
  it('after a reboot, swaps to the fresh session and closes the old one', async () => {
    const oldSession = fakeSshSession(OLD_IP)
    const freshSession = fakeSshSession(OLD_IP)
    const link = new PrinterLink(oldSession, JOB_PRINTER, linkDeps(async () => freshSession))

    await expect(link.waitBack()).resolves.toEqual({ ip: OLD_IP })
    expect(oldSession.close).toHaveBeenCalledTimes(1)
    expect(link.current()).toBe(freshSession)
  })

  it('after a reboot onto a new address, swaps to the session there and closes the old one', async () => {
    const oldSession = fakeSshSession(OLD_IP)
    const newSession = fakeSshSession(NEW_IP)
    const link = new PrinterLink(oldSession, JOB_PRINTER, movedPrinterDeps(newSession))

    await expect(link.waitBack()).resolves.toEqual({ ip: NEW_IP })
    expect(oldSession.close).toHaveBeenCalledTimes(1)
    expect(link.current()).toBe(newSession)
  })

  it('closes a session that arrives after the job ended, so none is left open', async () => {
    const freshSession = fakeSshSession(OLD_IP)
    const link = new PrinterLink(fakeSshSession(OLD_IP), UNNAMED_PRINTER, linkDeps(async () => {
      link.close()

      return freshSession
    }))

    await expect(link.waitBack()).rejects.toMatchObject({ code: 'ECONNRESET' })
    expect(freshSession.close).toHaveBeenCalledTimes(1)
  })
})

describe('printer link: one wait at a time, one close', () => {
  it('joins calls made while a wait runs, so one fresh session replaces the old one', async () => {
    const connectAt = vi.fn(async (ip: string) => fakeSshSession(ip))
    const link = new PrinterLink(fakeSshSession(OLD_IP), JOB_PRINTER, linkDeps(connectAt))
    const [firstWait, secondWait] = await Promise.all([link.waitBack(), link.waitBack()])

    expect(firstWait).toEqual(secondWait)
    expect(connectAt).toHaveBeenCalledTimes(1)
  })

  it('starts a new wait once the last one is over', async () => {
    const connectAt = vi.fn(async (ip: string) => fakeSshSession(ip))
    const link = new PrinterLink(fakeSshSession(OLD_IP), JOB_PRINTER, linkDeps(connectAt))
    await link.waitBack()
    await link.waitBack()

    expect(connectAt).toHaveBeenCalledTimes(2)
  })

  it('closes its session once, however often it is closed', () => {
    const session = fakeSshSession(OLD_IP)
    const link = new PrinterLink(session, UNNAMED_PRINTER, linkDeps(async (ip) => fakeSshSession(ip)))
    link.close()
    link.close()

    expect(session.close).toHaveBeenCalledTimes(1)
  })
})
