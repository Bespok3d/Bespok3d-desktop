// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { isConnectionError } from './ssh-connection-error'

function errorWithCode(message: string, code: string): Error {
  return Object.assign(new Error(message), { code })
}

describe('isConnectionError', () => {
  it('knows a broken link by its code', () => {
    expect(isConnectionError(errorWithCode('read failed', 'ECONNRESET'))).toBe(true)
    expect(isConnectionError(errorWithCode('connect failed', 'ECONNREFUSED'))).toBe(true)
    expect(isConnectionError(errorWithCode('connect failed', 'ETIMEDOUT'))).toBe(true)
    expect(isConnectionError(errorWithCode('write failed', 'ENOTCONN'))).toBe(true)
  })

  it('knows a broken link by what the SSH library says', () => {
    expect(isConnectionError(new Error('Connection closed'))).toBe(true)
    expect(isConnectionError(new Error('Not connected'))).toBe(true)
    expect(isConnectionError(new Error('No response from server'))).toBe(true)
    expect(isConnectionError(new Error('Timed out while waiting for handshake'))).toBe(true)
  })

  // An SSH failure inside an adapter step reaches the app as its message alone.
  it('knows a broken link by the code named in a message that lost its code', () => {
    expect(isConnectionError(new Error('read ECONNRESET'))).toBe(true)
    expect(isConnectionError(new Error('connect ECONNREFUSED 192.0.2.5:22'))).toBe(true)
  })

  it('treats a printer that refused the work as a real failure', () => {
    expect(isConnectionError(new Error('The printer is not enrolled'))).toBe(false)
    expect(isConnectionError(errorWithCode('no such file', 'ENOENT'))).toBe(false)
    expect(isConnectionError('Connection closed')).toBe(false)
    expect(isConnectionError(new Error('Setting XECONNRESETX was refused'))).toBe(false)
  })
})
