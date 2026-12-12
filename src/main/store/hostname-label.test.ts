// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { hostnameLabel } from './hostname-label'

describe('hostnameLabel', () => {
  it('lowercases a name with capitals', () => {
    expect(hostnameLabel('unU1-printer')).toBe('unu1-printer')
  })

  it('turns a space, dot, @ or _ inside the name into a hyphen', () => {
    expect(hostnameLabel('Workshop U1')).toBe('workshop-u1')
    expect(hostnameLabel('my.printer')).toBe('my-printer')
    expect(hostnameLabel('lab@home_2')).toBe('lab-home-2')
  })

  it('drops characters a hostname cannot hold', () => {
    expect(hostnameLabel('Prüsa!')).toBe('prsa')
  })

  it('starts and ends with a letter or a digit', () => {
    expect(hostnameLabel('--printer.')).toBe('printer')
  })

  it('is empty when nothing usable is left', () => {
    expect(hostnameLabel('!!!')).toBe('')
  })

  it('keeps at most 63 bytes, counting a non-ASCII letter by its bytes as Tailscale does', () => {
    expect(hostnameLabel('a'.repeat(70))).toBe('a'.repeat(63))
    expect(hostnameLabel(`${'ü'.repeat(31)}${'a'.repeat(5)}`)).toBe('a')
  })

  it('drops a trailing .local, .localdomain or .lan as Tailscale does', () => {
    expect(hostnameLabel('printer.local')).toBe('printer')
    expect(hostnameLabel('printer.localdomain')).toBe('printer')
    expect(hostnameLabel('printer.lan')).toBe('printer')
    expect(hostnameLabel('printer.lan.local')).toBe('printer')
  })
})
