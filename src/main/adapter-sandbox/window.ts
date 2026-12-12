// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The hidden window an adapter client runs in. It never shows, cannot open or navigate anywhere,
// and gets its port only after the page has loaded, through the sandbox preload.
// A failed load counts as a lost sandbox: the job never started, and retrying may work.
import { BrowserWindow, MessageChannelMain, type MessagePortMain, type Session, type WebContents } from 'electron'

import { PORT_CHANNEL } from './channels'
import { LossWatch } from './loss-watch'
import { lostConnectionError } from './lost-connection'
import { ADAPTER_PAGE_URL } from './scheme'
import { HANDSHAKE_LIMIT_MS, withTimeout } from './timeouts'

export interface SandboxWindow {
  port: MessagePortMain
  onLost: (listener: (reason: string) => void) => void
  destroy: () => void
}

export interface SandboxWindowOptions {
  lockedSession: Session
  preloadPath: string
}

function hiddenWindow({ lockedSession, preloadPath }: SandboxWindowOptions): BrowserWindow {
  return new BrowserWindow({
    // The page must start shown even though the window never does. Chromium moves the renderer of a
    // hidden page to the background priority band, where it misses the handshake and step limits on a
    // busy machine; backgroundThrottling below only stops later hiding, it never un-hides a page.
    show: false,
    skipTaskbar: true,
    webPreferences: {
      session: lockedSession,
      preload: preloadPath,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      webviewTag: false,
      devTools: false,
      spellcheck: false,
      navigateOnDragDrop: false,
      // A hidden page is throttled by default, which would slow every step for no reason.
      backgroundThrottling: false,
    },
  })
}

function denyEscapes(contents: WebContents): void {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-navigate', (event) => event.preventDefault())
  contents.on('will-attach-webview', (event) => event.preventDefault())
  contents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')
}

function watchForLoss(contents: WebContents, lossWatch: LossWatch): void {
  contents.on('render-process-gone', (_event, details) => lossWatch.report(`renderer gone: ${details.reason}`))
  contents.on('unresponsive', () => lossWatch.report('renderer unresponsive'))
  contents.on('destroyed', () => lossWatch.report('window destroyed'))
}

// A client that loops or crashes while its script loads never finishes the load, so the load gets
// the handshake limit and any loss during it ends it.
async function loadPage(window: BrowserWindow, lossWatch: LossWatch): Promise<void> {
  const lostDuringLoad = lossWatch.whenLost.then((reason) => Promise.reject(new Error(reason)))
  const loaded = Promise.race([window.loadURL(ADAPTER_PAGE_URL), lostDuringLoad])
  await withTimeout(loaded, HANDSHAKE_LIMIT_MS, 'Loading the adapter client')
}

function destroyWindow(window: BrowserWindow): void {
  if (!window.isDestroyed()) window.destroy()
}

export async function openSandboxWindow(options: SandboxWindowOptions): Promise<SandboxWindow> {
  const window = hiddenWindow(options)
  const channel = new MessageChannelMain()
  const lossWatch = new LossWatch()
  denyEscapes(window.webContents)
  watchForLoss(window.webContents, lossWatch)
  try {
    await loadPage(window, lossWatch)
  } catch (loadError) {
    destroyWindow(window)
    channel.port1.close()
    throw lostConnectionError(loadError)
  }
  window.webContents.postMessage(PORT_CHANNEL, null, [channel.port2])

  return {
    port: channel.port1,
    onLost: (listener) => lossWatch.onLost(listener),
    destroy: () => destroyWindow(window),
  }
}
