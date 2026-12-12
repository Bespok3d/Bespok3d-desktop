// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowserWindow, Event, WebContentsWillNavigateEventParams } from 'electron'
import { isAppPage } from './app-page'
import { openOrReportWebLink } from './external-link'

// The main window shows the app's own page and nothing else: its preload hands that page the printers,
// the keys and the sign-in. A link that would open a new window or move this one goes to the browser
// instead, or is refused there.
function keepOnAppPage(win: BrowserWindow, details: Event<WebContentsWillNavigateEventParams>): void {
  if (isAppPage(details.url)) return
  details.preventDefault()
  void openOrReportWebLink(details.url, win.webContents)
}

export function guardMainWindow(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(({ url }) => {
    void openOrReportWebLink(url, win.webContents)

    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (details) => keepOnAppPage(win, details))
}
