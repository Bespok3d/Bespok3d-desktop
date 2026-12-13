// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowserWindow } from 'electron'
import { updatePrinter } from '../printers'
import type { BatchResult } from '../daemon-client/batch-result'
import { fetchCapabilities, uninstallPlugin, uninstallBatch } from '../daemon-client/client'
import { getManagedRecord, parseCaps, DAEMON_QUERY_TIMEOUT_MS } from '../daemon-client/status'
import { readableDaemonFailure } from '../daemon-client/guard'
import { sendAppStep } from './progress'
import { retainRemovalProvenance } from './record-sync'
import { ERASE_NEEDS_NEWER_DAEMON, daemonHandlesPluginData } from './plugin-data-floor'

export async function runStoreUninstall(
  win: BrowserWindow,
  printerId: string,
  pluginId: string,
  cascade?: boolean,
  eraseData?: boolean,
): Promise<string[]> {
  const record = getManagedRecord(printerId)
  if (eraseData && !daemonHandlesPluginData(record.daemonVersion)) throw new Error(ERASE_NEEDS_NEWER_DAEMON)
  sendAppStep(win, printerId, pluginId, 'removing')
  try {
    await uninstallPlugin(record, pluginId, cascade, eraseData)
  } catch (error) {
    throw readableDaemonFailure(error)
  }
  sendAppStep(win, printerId, pluginId, 'refreshing_installed')
  const parsed = parseCaps(await fetchCapabilities(record, DAEMON_QUERY_TIMEOUT_MS), record)
  updatePrinter(printerId, (current) => ({ ...parsed, ...retainRemovalProvenance(current, parsed.installedIds) }))

  return parsed.installedIds
}

// Remove several plugins in one daemon batch (one deferred restart through the safety net), then prune
// each removed plugin's provenance to the still-installed set. The renderer resolves cascade dependents
// locally and passes cascade=true; the daemon's dependents 409 is the backstop, surfaced readably.
export async function runStoreUninstallBatch(printerId: string, pluginIds: string[], cascade: boolean): Promise<BatchResult> {
  const record = getManagedRecord(printerId)
  const result = await uninstallBatch(record, pluginIds, cascade).catch((error: unknown) => {
    throw readableDaemonFailure(error)
  })
  const parsed = parseCaps(await fetchCapabilities(record, DAEMON_QUERY_TIMEOUT_MS), record)
  updatePrinter(printerId, (current) => ({ ...parsed, ...retainRemovalProvenance(current, parsed.installedIds) }))

  return result
}
