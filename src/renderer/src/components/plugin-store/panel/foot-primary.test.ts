// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { footPrimaryKey, type PrimaryInput } from './foot-primary'

const IDLE: PrimaryInput = { installed: false, hasUpdate: false, switching: false, newerSameChannel: false, printActive: false, installQueued: false }

describe('footPrimaryKey', () => {
  it.each([
    ['a plugin not on the printer installs', {}, 'btn.install'],
    ['an installed plugin with a newer build updates', { installed: true, hasUpdate: true }, 'btn.update'],
    ['a newer build on the followed channel updates even from another pick', { installed: true, switching: true, newerSameChannel: true }, 'btn.update'],
    ['another pick on an installed plugin switches version', { installed: true, switching: true }, 'btn.switch_version'],
    ['an installed plugin with nothing newer reinstalls', { installed: true }, 'btn.reinstall'],
  ])('%s', (_name, change, expected) => {
    expect(footPrimaryKey({ ...IDLE, ...change })).toBe(expected)
  })

  it.each([
    ['btn.queue_install', {}],
    ['btn.queue_update', { installed: true, hasUpdate: true }],
    ['btn.queue_switch_version', { installed: true, switching: true }],
    ['btn.queue_reinstall', { installed: true }],
  ])('while printing the label is %s', (expected, change) => {
    expect(footPrimaryKey({ ...IDLE, ...change, printActive: true })).toBe(expected)
  })

  it('a queued install offers to remove it, print or not', () => {
    expect(footPrimaryKey({ ...IDLE, installQueued: true, printActive: true })).toBe('btn.remove_from_queue')
    expect(footPrimaryKey({ ...IDLE, installed: true, installQueued: true })).toBe('btn.remove_from_queue')
  })
})
