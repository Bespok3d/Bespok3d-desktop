// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { interpolate } from './index'

describe('interpolate', () => {
  it('fills every placeholder it has a value for', () => {
    expect(interpolate('{plugin} on {printer}', { plugin: 'camera', printer: 'U1' })).toBe('camera on U1')
  })

  it('leaves a placeholder it has no value for as written', () => {
    expect(interpolate('{plugin} on {printer}', { plugin: 'camera' })).toBe('camera on {printer}')
  })

  // A plugin name or a printer's answer can hold braces; it is shown as written, never filled in.
  it('inserts a value holding a placeholder as is', () => {
    expect(interpolate('{plugin} on {printer}', { plugin: '{printer}', printer: 'U1' })).toBe('{printer} on U1')
  })
})
