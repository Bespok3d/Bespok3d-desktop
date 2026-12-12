// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Mock } from 'vitest'
import type { BrowserWindow } from 'electron'

const openOrReportWebLink = vi.hoisted(() => vi.fn(() => Promise.resolve()))

vi.mock('./external-link', () => ({ openOrReportWebLink }))
vi.mock('./app-page', () => ({ isAppPage: (pageUrl: string) => pageUrl.startsWith('file:///Applications/Bespok3d.app/') }))

import { guardMainWindow } from './main-window-guard'

const APP_PAGE = 'file:///Applications/Bespok3d.app/Contents/Resources/app/out/renderer/index.html'

type NavigationListener = (details: { url: string; preventDefault: () => void }) => void
type WindowOpenHandler = (details: { url: string }) => { action: string }

function guardedWindow(): { navigate: NavigationListener; openWindow: WindowOpenHandler; webContents: object } {
  const handlers: { navigate?: NavigationListener; openWindow?: WindowOpenHandler } = {}
  const webContents = {
    setWindowOpenHandler: (handler: WindowOpenHandler) => { handlers.openWindow = handler },
    on: (_eventName: string, listener: NavigationListener) => { handlers.navigate = listener },
  }
  guardMainWindow({ webContents } as unknown as BrowserWindow)

  return { navigate: handlers.navigate as NavigationListener, openWindow: handlers.openWindow as WindowOpenHandler, webContents }
}

function navigation(url: string): { url: string; preventDefault: Mock<() => void> } {
  return { url, preventDefault: vi.fn<() => void>() }
}

beforeEach(() => openOrReportWebLink.mockClear())

// Without the guard, a link in the page moved the main window itself to that page, and the page kept
// the preload that reaches the printers, the keys and the sign-in.
describe('the main window shows the app page and nothing else', () => {
  it('stops the window leaving for a web page and opens that page in the browser', () => {
    const win = guardedWindow()
    const leaving = navigation('https://evil.example/')

    win.navigate(leaving)

    expect(leaving.preventDefault).toHaveBeenCalled()
    expect(openOrReportWebLink).toHaveBeenCalledWith('https://evil.example/', win.webContents)
  })

  it('stops the window loading another file', () => {
    const leaving = navigation('file:///Users/someone/Downloads/page.html')

    guardedWindow().navigate(leaving)

    expect(leaving.preventDefault).toHaveBeenCalled()
  })

  it('lets the app page load itself again', () => {
    const reload = navigation(APP_PAGE)

    guardedWindow().navigate(reload)

    expect(reload.preventDefault).not.toHaveBeenCalled()
    expect(openOrReportWebLink).not.toHaveBeenCalled()
  })

  it('opens no new window, and sends its link to the browser', () => {
    const win = guardedWindow()

    expect(win.openWindow({ url: 'https://bespok3d.app' })).toEqual({ action: 'deny' })
    expect(openOrReportWebLink).toHaveBeenCalledWith('https://bespok3d.app', win.webContents)
  })
})
