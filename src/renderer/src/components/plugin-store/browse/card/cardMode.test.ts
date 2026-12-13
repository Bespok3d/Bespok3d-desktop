// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { cardMode } from './cardMode'

describe('cardMode', () => {
  it('is idle with nothing going on', () => {
    expect(cardMode({ phase: 'idle' })).toBe('idle')
  })

  it('shows the running install', () => {
    expect(cardMode({ phase: 'working' })).toBe('working')
  })

  it('shows a failure over a fresh install mark', () => {
    expect(cardMode({ phase: 'error', justInstalled: true })).toBe('error')
  })

  it('shows the finished install when nothing else is going on', () => {
    expect(cardMode({ phase: 'idle', justInstalled: true })).toBe('done')
  })

  it('waiting for settings outranks everything, since nothing runs until they are in', () => {
    expect(cardMode({ phase: 'working', awaitingSettings: true, justInstalled: true })).toBe('settings')
  })
})
