// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { disabledFrom, enabledFrom, fallbackDefault, withSwitch } from './channel-choice'

describe('channel choice', () => {
  it('turns the saved opt-outs into the channels switched on, in channel order', () => {
    expect(enabledFrom(['testing', 'experiment'])).toEqual(['lts', 'stable', 'rc'])
    expect(disabledFrom(['rc', 'lts'])).toEqual(['stable', 'testing', 'experiment'])
  })

  it('keeps the default while it is on and moves it to the first channel on when it goes off', () => {
    expect(fallbackDefault(['lts', 'stable'], 'stable')).toBe('stable')
    expect(fallbackDefault(['stable', 'rc'], 'lts')).toBe('stable')
  })

  it('keeps the default when every channel is off, as there is nothing to move it to', () => {
    expect(fallbackDefault([], 'rc')).toBe('rc')
  })

  it('switches one channel and keeps channel order', () => {
    expect(withSwitch(['rc', 'stable'], 'lts', true)).toEqual(['lts', 'stable', 'rc'])
    expect(withSwitch(['lts', 'stable', 'rc'], 'stable', false)).toEqual(['lts', 'rc'])
  })
})
