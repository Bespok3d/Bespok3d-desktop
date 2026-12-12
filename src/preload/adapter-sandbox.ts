// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The whole bridge an adapter client gets: one message port to the app. The sandbox report goes
// first, before the page can hold the port, so the app knows it comes from here and not the client.
import { PORT_HANDOFF_MESSAGE } from '@bespok3d/contract/adapter-sdk'
import { ipcRenderer } from 'electron'

import { PORT_CHANNEL } from '../main/adapter-sandbox/channels'

// The preload builds with Node types only, without the DOM; this is the one window call it makes.
declare const window: { postMessage: (message: string, targetOrigin: string, transfer: unknown[]) => void }

ipcRenderer.once(PORT_CHANNEL, (event) => {
  const [port] = event.ports
  if (port === undefined) return
  port.postMessage({ kind: 'sandbox-report', sandboxed: process.sandboxed === true })
  window.postMessage(PORT_HANDOFF_MESSAGE, '*', [port])
})
