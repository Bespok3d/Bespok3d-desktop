// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A build with no release feed cannot update itself. A screen that asked for a check must still get an
// answer, so it can send the user to the website instead of waiting forever.
import { describe, it, expect, vi } from 'vitest'

const openExternal = vi.fn()

vi.mock('electron', () => ({ app: { getVersion: () => '0.7.8', getPath: () => '' }, shell: { openExternal: (url: string) => openExternal(url) } }))
vi.mock('electron-updater', () => ({ autoUpdater: { on: vi.fn(), removeAllListeners: vi.fn() } }))
vi.mock('../settings', () => ({ loadSettings: () => ({}), saveSettings: () => ({}) }))
vi.mock('../channel', () => ({ APP_CHANNEL: {}, releaseRepository: () => null }))
vi.mock('../analytics', () => ({ reportEvent: vi.fn() }))

import { checkForUpdatesNow } from './index'
import { openBespok3dWebsite } from './website'

function windowCatchingMessages() {
  const send = vi.fn()

  return { send, getMainWindow: () => ({ webContents: { send } }) as never }
}

describe('a build with no release feed', () => {
  it('answers a check with "nothing published here" instead of staying silent', () => {
    const mainWindow = windowCatchingMessages()
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    checkForUpdatesNow(mainWindow.getMainWindow)

    expect(mainWindow.send).toHaveBeenCalledWith('app-update:error', { problem: 'noFeed', detail: 'This build has no release feed to check' })
  })
})

describe('the website fallback', () => {
  it('opens bespok3d.app', () => {
    openBespok3dWebsite()

    expect(openExternal).toHaveBeenCalledWith('https://bespok3d.app/')
  })
})
