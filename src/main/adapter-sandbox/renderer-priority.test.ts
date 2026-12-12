// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFileSync } from 'fs'
import { describe, expect, it, vi } from 'vitest'

const appendSwitch = vi.hoisted(() => vi.fn())
vi.mock('electron', () => ({ app: { commandLine: { appendSwitch } } }))

import { keepAdapterRendererForeground } from './renderer-priority'

const APP_MAIN_SOURCE = readFileSync(new URL('../index.ts', import.meta.url), 'utf-8')

describe('the hidden adapter renderer on a busy machine', () => {
  it('switches off Chromium renderer backgrounding', () => {
    keepAdapterRendererForeground()

    expect(appendSwitch).toHaveBeenCalledWith('disable-renderer-backgrounding')
  })

  it('is kept in the foreground band by the app itself, before the app is ready', () => {
    const switchAt = APP_MAIN_SOURCE.indexOf('\nkeepAdapterRendererForeground()')
    const readyAt = APP_MAIN_SOURCE.indexOf('app.whenReady()')

    expect(switchAt).toBeGreaterThan(-1)
    expect(switchAt).toBeLessThan(readyAt)
  })
})
