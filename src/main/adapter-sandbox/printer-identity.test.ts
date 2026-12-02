// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest'

import { fakeSshSession } from './fake-ssh-session'
import { parseBoardSerial, parsePrinterHostname, readPrinterIdentity } from './printer-identity'
import { IDENTITY_READ_LIMIT_MS } from './timeouts'

const PRINTER_IP = '192.0.2.10'

afterEach(() => {
  vi.useRealTimers()
})

describe('printer hostname', () => {
  it('keeps a plain host label', () => {
    expect(parsePrinterHostname('u1-ab12\n')).toBe('u1-ab12')
  })

  it.each(['', 'two words', 'name;reboot', 'a.b', 'x'.repeat(64)])('ignores %j', (commandOutput) => {
    expect(parsePrinterHostname(commandOutput)).toBeNull()
  })
})

describe('printer board serial', () => {
  it('keeps the serial the board reports', () => {
    expect(parseBoardSerial('bad89b49504e1566')).toBe('bad89b49504e1566')
  })

  it.each(['', 'abc', 'two words', 'ab;cd', 'x'.repeat(65)])('ignores %j', (commandOutput) => {
    expect(parseBoardSerial(commandOutput)).toBeNull()
  })
})

describe('reading who the printer is', () => {
  it('reads the name and the board serial on the job session', async () => {
    const session = fakeSshSession(PRINTER_IP)
    session.exec.mockImplementation(async (command) => (command === 'hostname' ? 'lava\n' : 'bad89b49504e1566'))

    await expect(readPrinterIdentity(session)).resolves.toEqual({ hostname: 'lava', boardSerial: 'bad89b49504e1566' })
    expect(session.close).not.toHaveBeenCalled()
  })

  it('closes the session when the printer cannot say who it is', async () => {
    const session = fakeSshSession(PRINTER_IP)
    session.exec.mockRejectedValue(new Error('Connection closed'))

    await expect(readPrinterIdentity(session)).rejects.toThrow('Connection closed')
    expect(session.close).toHaveBeenCalledTimes(1)
  })

  it('opens the job without a board serial when the printer has none', async () => {
    const session = fakeSshSession(PRINTER_IP)
    session.exec.mockImplementation(async (command) => (command === 'hostname' ? 'lava\n' : ''))

    await expect(readPrinterIdentity(session)).resolves.toEqual({ hostname: 'lava', boardSerial: null })
    expect(session.close).not.toHaveBeenCalled()
  })

  it('gives up and closes the session when the printer never answers', async () => {
    vi.useFakeTimers()
    const session = fakeSshSession(PRINTER_IP)
    session.exec.mockReturnValue(new Promise(() => undefined))

    const identity = expect(readPrinterIdentity(session)).rejects.toThrow('Reading the printer name timed out')
    await vi.advanceTimersByTimeAsync(IDENTITY_READ_LIMIT_MS)
    await identity
    expect(session.close).toHaveBeenCalledTimes(1)
  })
})
