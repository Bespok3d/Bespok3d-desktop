// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { needsMappedRunasUser, packageRunasRefusal } from './runas-fit'

const U1_FLAGS = ['managed-service', 'runas:klipper', 'runas:web']

describe('packageRunasRefusal', () => {
  it('names the plugin and every kind of user this printer does not offer', () => {
    const refusal = packageRunasRefusal('octoeverywhere', ['klipper', 'guest', 'nobody'], U1_FLAGS)

    expect(refusal).toContain('octoeverywhere')
    expect(refusal).toContain('(guest, nobody)')
    expect(refusal).toContain("A newer printer support package may add it.")
  })

  it('lets through a package whose every kind of user the printer offers', () => {
    expect(packageRunasRefusal('octoeverywhere', ['klipper', 'web'], U1_FLAGS)).toBeNull()
  })

  it('needs no flag for root, which every printer runs', () => {
    expect(packageRunasRefusal('tailscale', ['root'], [])).toBeNull()
  })

  it('refuses nothing when the printer did not say what it offers', () => {
    expect(packageRunasRefusal('octoeverywhere', ['guest'], null)).toBeNull()
  })

  it('refuses nothing on a list entry built before the field existed, or one that is malformed', () => {
    expect(packageRunasRefusal('octoeverywhere', undefined, U1_FLAGS)).toBeNull()
    expect(packageRunasRefusal('octoeverywhere', 'guest', U1_FLAGS)).toBeNull()
    expect(packageRunasRefusal('octoeverywhere', [7, null], U1_FLAGS)).toBeNull()
  })
})

describe('needsMappedRunasUser', () => {
  it('is true only for a list naming a kind of user other than root', () => {
    expect(needsMappedRunasUser(['root', 'guest'])).toBe(true)
    expect(needsMappedRunasUser(['root'])).toBe(false)
    expect(needsMappedRunasUser([])).toBe(false)
    expect(needsMappedRunasUser(undefined)).toBe(false)
  })
})
