// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { type BrowserWindow } from 'electron'
import { handleFromApp } from '../app-ipc'
import { updatePrinter, appendPluginCapture, pluginCaptures } from '../printers'
import type { ReleaseChannel } from '../settings'
import type { InstallLog } from '@bespok3d/contract'
import type { BatchResult } from '../daemon-client/batch-result'
import { fetchCapabilities, fetchPluginConfig, recoverAfterReboot } from '../daemon-client/client'
import { getManagedRecord, parseCaps, DAEMON_QUERY_TIMEOUT_MS } from '../daemon-client/status'
import { recordAppliedVars } from './record-sync'
import { watchPluginLog, unwatchPluginLog } from '../daemon-client/feeds/plugin-log'
import { sendProgress } from './progress'
import { installGuarded } from './install'
import { reconfigureGuarded } from './reconfigure'
import { runStoreUninstall, runStoreUninstallBatch } from './uninstall'
import { savePluginDataBackup } from './plugin-data-backup'
import { runStoreUpdateBatch, runStoreInstallBatch, type PluginUpdateSpec } from './update-batch'
import { streamRecoverProgress } from './batch-progress'
import { repairWithRestoredFiles } from './restore-changed-files'

function registerPluginLogHandlers(getMainWindow: () => BrowserWindow): void {
  handleFromApp('store:watchPluginLog', (_ev, printerId: string, pluginId: string) =>
    watchPluginLog(printerId, pluginId, (event) => {
      const captures = appendPluginCapture(event.printerId, event.pluginId, event.value)
      const win = getMainWindow()
      if (win && !win.isDestroyed()) win.webContents.send('store:pluginLog', { ...event, captures })
    })
  )
  handleFromApp('store:unwatchPluginLog', (_ev, printerId: string, pluginId: string) =>
    unwatchPluginLog(printerId, pluginId),
  )
  handleFromApp('store:pluginCaptures', (_ev, printerId: string, pluginId: string) =>
    pluginCaptures(printerId, pluginId),
  )
}

function registerBatchHandlers(getMainWindow: () => BrowserWindow): void {
  handleFromApp('store:update-batch', (_ev, printerId: string, updates: PluginUpdateSpec[]) =>
    runStoreUpdateBatch(getMainWindow(), printerId, updates),
  )

  handleFromApp('store:install-batch', (_ev, printerId: string, specs: PluginUpdateSpec[]) =>
    runStoreInstallBatch(getMainWindow(), printerId, specs),
  )

  handleFromApp('store:uninstall-batch', (_ev, printerId: string, pluginIds: string[], cascade: boolean) =>
    runStoreUninstallBatch(printerId, pluginIds, cascade),
  )
}

function registerRemovalHandlers(getMainWindow: () => BrowserWindow): void {
  handleFromApp('store:uninstall', (_ev, printerId: string, pluginId: string, cascade?: boolean, eraseData?: boolean) =>
    runStoreUninstall(getMainWindow(), printerId, pluginId, cascade, eraseData),
  )

  handleFromApp('store:backup-data', (_ev, printerId: string, pluginId: string) =>
    savePluginDataBackup(getMainWindow(), printerId, pluginId),
  )
}

export function registerStoreHandlers(getMainWindow: () => BrowserWindow): void {
  registerPluginLogHandlers(getMainWindow)
  registerBatchHandlers(getMainWindow)
  registerRemovalHandlers(getMainWindow)
  handleFromApp('store:capabilities', async (_ev, printerId: string) => {
    const record = getManagedRecord(printerId)
    const caps = await fetchCapabilities(record)
    const parsed = parseCaps(caps, record)
    updatePrinter(printerId, parsed)

    return { ...caps, installed: parsed.installedVersions, endpoints: parsed.endpoints }
  })

  handleFromApp(
    'store:install',
    (_ev, printerId: string, pluginId: string, vars?: Record<string, string>, depIds?: string[], sourceUrl?: string, channel?: ReleaseChannel) =>
      installGuarded(getMainWindow(), printerId, pluginId, vars, depIds, sourceUrl, channel),
  )

  handleFromApp('store:reconfigure', async (_ev, printerId: string, pluginId: string, vars: Record<string, string>) => {
    const win = getMainWindow()
    const record = getManagedRecord(printerId)
    sendProgress(win, printerId, pluginId, 'Updating config on printer…')
    const log: InstallLog = await reconfigureGuarded(record, pluginId, vars)
    sendProgress(win, printerId, pluginId, 'Refreshing…')
    const parsed = parseCaps(await fetchCapabilities(record), record)
    updatePrinter(printerId, (current) => ({ ...parsed, ...recordAppliedVars(current, pluginId, vars, new Date().toISOString()) }))

    return { installedIds: parsed.installedIds, log }
  })

  // The Config tab's tier-1 truth read: the vars the daemon persisted for this plugin, null when the
  // daemon cannot vouch for one (unknown plugin, or a pre-0.12.12 daemon without the route).
  handleFromApp('store:pluginConfig', (_ev, printerId: string, pluginId: string) =>
    fetchPluginConfig(getManagedRecord(printerId), pluginId, DAEMON_QUERY_TIMEOUT_MS),
  )

  // The live feed is opened (and awaited) before the call, as a batch does, so the user watches
  // recovery name each plugin it puts back instead of waiting on a spinner.
  handleFromApp('store:recover', async (_ev, printerId: string, rebootFollows: boolean): Promise<BatchResult> => {
    const record = getManagedRecord(printerId)
    const closeProgress = await streamRecoverProgress(getMainWindow(), printerId, record)

    return repairWithRestoredFiles(record, rebootFollows).finally(closeProgress)
  })

  handleFromApp('store:recoverAfterReboot', (_ev, printerId: string): Promise<BatchResult> =>
    recoverAfterReboot(getManagedRecord(printerId)),
  )
}
