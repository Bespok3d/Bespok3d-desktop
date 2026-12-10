// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'

import { isTimeoutError, timeoutError } from './timeouts'

describe('isTimeoutError', () => {
  it('knows the failure of a call that ran out of time', () => {
    expect(isTimeoutError(timeoutError('printer.exec', 600_000))).toBe(true)
  })

  it('knows it after the adapter passed it on as its step failure', () => {
    expect(isTimeoutError(new Error('Could not check the setup: printer.exec timed out after 600 s'))).toBe(true)
  })

  it('does not take an adapter reason that only mentions a timeout for one', () => {
    expect(isTimeoutError(new Error('The overlay mount timed out after the firmware update; run full recovery'))).toBe(false)
  })

  it('does not take something that is not an error for one', () => {
    expect(isTimeoutError('printer.exec timed out after 600 s')).toBe(false)
  })
})
