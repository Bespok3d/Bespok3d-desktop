// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { contextBridge, ipcRenderer } from 'electron'
import { subscribe } from './subscribe'
import type { B3dRoute } from '../main/protocol/url'
import type { LinkRefusal } from '../main/external-link'
import { settingsApi } from './settings'
import { appUpdateApi } from './app-update'
import { keysApi } from './keys'
import { printersApi } from './printers'
import { accessApi } from './access'
import { mdnsApi } from './mdns'
import { netApi } from './net'
import { storeApi } from './store'
import { registryApi } from './registry'
import { localStoreApi } from './local-store'
import { devToolsApi } from './dev-tools'
import { gitHostApi } from './git-host'
import { analyticsApi } from './analytics'

const b3dAPI = {
  platform: process.platform,
  arch: process.arch,
  // Set B3D_DEV_FEATURES=1 to reveal the parts a release build hides (Create, Keys, Labs) in a
  // packaged app. A dev run shows them anyway (utils/unreleased-features.ts).
  unreleasedFeaturesForced: process.env.B3D_DEV_FEATURES === '1',
  // Read from main: only main knows where this build keeps the daemon package it ships, and that
  // lookup needs electron's app paths, which preload must not pull in.
  daemonExpectedVersion: ipcRenderer.sendSync('daemon:expected-version') as string,
  // A link the app does not open is not an error here: it comes back through onLinkRefused.
  openUrl: (url: string): Promise<void> => ipcRenderer.invoke('shell:openUrl', url),
  onLinkRefused: (callback: (refusal: LinkRefusal) => void): (() => void) => subscribe('shell:link-refused', callback),
  // The menu "About" item (macOS app menu / Help menu elsewhere) opens our Settings > About pane.
  onOpenAbout: (callback: () => void): (() => void) => subscribe('app:open-about', callback),
  // The menu "Settings…" item (Cmd+, / Ctrl+,) opens Settings where the header's gear would.
  onOpenSettings: (callback: () => void): (() => void) => subscribe('app:open-settings', callback),
  // A b3d:// deep link the OS handed us (entity / registry-add / printer); the renderer confirms
  // before any state change. Auth callbacks never reach here (the PKCE waiter consumes them).
  onB3dOpen: (callback: (route: B3dRoute) => void): (() => void) => subscribe('b3d:open', callback),

  settings: settingsApi,
  appUpdate: appUpdateApi,
  keys: keysApi,
  printers: printersApi,
  access: accessApi,
  mdns: mdnsApi,
  net: netApi,
  store: storeApi,
  registry: registryApi,
  localStore: localStoreApi,
  devTools: devToolsApi,
  gitHost: gitHostApi,
  analytics: analyticsApi,
}

// The single source of truth for the renderer's window.b3d surface: env.d.ts binds Window['b3d'] to
// this, so the typed API and the runtime bridge can never drift.
export type B3dApi = typeof b3dAPI

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('b3d', b3dAPI)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-expect-error not isolated
  window.b3d = b3dAPI
}
