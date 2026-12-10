// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { whyTheListExpired } from './index-expiry'

const NOW = new Date('2026-12-10T12:00:00Z')

describe('whyTheListExpired', () => {
  it('lets an older list with no end date load', () => {
    expect(whyTheListExpired({}, NOW)).toBeNull()
  })

  it('lets a list load before its end date', () => {
    expect(whyTheListExpired({ expires: '2027-01-09T12:00:00Z' }, NOW)).toBeNull()
  })

  it('refuses a list past its end date', () => {
    expect(whyTheListExpired({ expires: '2026-12-01T00:00:00Z' }, NOW)).toBe('The list ran out of date on 2026-12-01T00:00:00Z')
  })

  it('refuses a list exactly at its end date', () => {
    expect(whyTheListExpired({ expires: NOW.toISOString() }, NOW)).not.toBeNull()
  })

  it('refuses an end date that cannot be read', () => {
    expect(whyTheListExpired({ expires: 'next week' }, NOW)).toBe('The list gives an end date that cannot be read')
    expect(whyTheListExpired({ expires: 12 }, NOW)).toBe('The list gives an end date that cannot be read')
  })
})
