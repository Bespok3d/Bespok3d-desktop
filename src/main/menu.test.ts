// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi, afterEach } from 'vitest'
import type { BrowserWindow, MenuItemConstructorOptions } from 'electron'

const builtTemplates: MenuItemConstructorOptions[][] = []

vi.mock('electron', () => ({
  app: { getName: () => 'Bespok3d' },
  Menu: {
    buildFromTemplate: (template: MenuItemConstructorOptions[]) => {
      builtTemplates.push(template)

      return {}
    },
    setApplicationMenu: vi.fn(),
  },
}))

import { installAppMenu } from './menu'

const savedPlatform = process.platform

function pretendPlatform(platform: NodeJS.Platform): void {
  Object.defineProperty(process, 'platform', { value: platform })
}

afterEach(() => {
  pretendPlatform(savedPlatform)
  builtTemplates.length = 0
})

function menuOn(platform: NodeJS.Platform, send: (channel: string) => void): MenuItemConstructorOptions[] {
  pretendPlatform(platform)
  installAppMenu(() => ({ webContents: { send } }) as unknown as BrowserWindow)

  return builtTemplates[builtTemplates.length - 1]
}

function settingsItemIn(menu: MenuItemConstructorOptions): MenuItemConstructorOptions | undefined {
  const items = (menu.submenu ?? []) as MenuItemConstructorOptions[]

  return items.find((item) => item.label === 'Settings…')
}

describe('the Settings menu item', () => {
  it('sits in the macOS app menu on Cmd+, and opens Settings', () => {
    const send = vi.fn()
    const appMenu = menuOn('darwin', send)[0]

    const settings = settingsItemIn(appMenu)
    expect(settings?.accelerator).toBe('CmdOrCtrl+,')
    settings?.click?.({} as never, undefined, {} as never)
    expect(send).toHaveBeenCalledWith('app:open-settings')
  })

  it.each(['win32', 'linux'] as NodeJS.Platform[])('leads the File menu on Ctrl+, on %s, which has no app menu', (platform) => {
    const fileMenu = menuOn(platform, vi.fn())[0]

    expect(fileMenu.label).toBe('File')
    expect(settingsItemIn(fileMenu)?.accelerator).toBe('CmdOrCtrl+,')
  })
})
