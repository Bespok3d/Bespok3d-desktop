// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/// <reference types="vite/client" />

import type { B3dApi } from '../../preload'

// The renderer imports these by name from '../env'; they are re-exported from their single source so
// the renderer never re-declares a main-process shape. PrinterRecord is the secret-stripped projection
// (the daemon credentials never cross IPC), so the renderer's PrinterRecord type cannot carry them.
export type { DiscoveredPrinterRecord } from '../../main/mdns'
export type { PublicPrinterRecord as PrinterRecord } from '../../main/printers'
export type { Catalog } from '../../main/registry'

declare global {
  const __APP_VERSION__: string

  // The window.b3d surface IS the preload bridge: binding it to typeof b3dAPI makes the typed API and
  // the runtime object one thing, so a handler added to the bridge needs no second declaration here.
  interface Window {
    b3d: B3dApi
  }

  // Wire and main-process types the renderer also names directly (not only through window.b3d). Each
  // is aliased from its single source, so an ambient name can never drift from the shape it mirrors.
  type AdapterInfo = import('../../main/adapters/catalogue').AdapterInfo
  type EnrollmentLog = import('../../main/printers').EnrollmentLog
  type EnrollmentLogStep = import('../../main/printers').EnrollmentLogStep
  type EnrollProgressEvent = import('../../main/enrollment').EnrollProgressEvent
  type PrintStateEvent = import('../../main/daemon-client/feeds/print-state').PrintStateEvent
  type ActiveWatchEvent = import('../../main/daemon-client/feeds/active-watch').ActiveWatchEvent
  type ActiveWatchSetting = import('../../main/daemon-client/active-watch-client').ActiveWatchSetting
  type ActiveWatchRemedyChoice = import('../../main/daemon-client/active-watch-client').ActiveWatchRemedyChoice
  type PluginLogPush = import('../../main/daemon-client/feeds/plugin-log').PluginLogPush
  type GitHostAccount = import('../../main/git-host/connector').GitHostAccount
  type GitHostSettings = import('../../main/git-host').GitHostSettings
  type GitHostConnectionRequest = import('../../main/git-host/connector').ConnectionRequest
  type TokenInfo = import('../../main/git-host/connector').TokenInfo
  type RepoInfo = import('../../main/git-host/connector').RepoInfo
  type UpdateAvailablePayload = import('../../main/app-update/view').UpdateAvailablePayload
  type AppReleaseRow = import('../../main/app-update/view').AppReleaseRow
  type AppReleaseListing = import('../../main/app-update/view').AppReleaseListing
  type UpdateProblem = import('../../main/app-update/problem').UpdateProblem
  type UpdateErrorPayload = import('../../main/app-update/problem').UpdateErrorPayload
  type UpdateFrequency = import('../../main/app-update/schedule').UpdateFrequency
  type AppSettings = import('../../main/settings').AppSettings
  type UpdatePrefs = Pick<AppSettings, 'appUpdateFrequency' | 'appUpdateAutoDownload' | 'appUpdateInstallOnQuit'>
  type CapabilitiesResult = import('@bespok3d/contract').CapabilitiesResult
  type PluginRecoveryResult = import('@bespok3d/contract').PluginRecoveryResult
  type BatchResult = import('../../main/daemon-client/batch-result').BatchResult
  type InstallLog = import('@bespok3d/contract').InstallLog
  type InstallLogItem = import('@bespok3d/contract').InstallLogItem
  type InstallLogPhase = import('@bespok3d/contract').InstallLogPhase
  type PluginUpdateSpec = import('../../main/store/update-batch').PluginUpdateSpec
  type PluginProgressEvent = import('../../main/store/progress').PluginProgressEvent
  type LocalRemoveResult = import('../../main/store/local-remove').LocalRemoveResult
  type PatchSession = import('../../main/dev-tools/types').PatchSession
}

export {}
