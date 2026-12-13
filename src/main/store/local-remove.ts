// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowserWindow } from 'electron'
import { errorMessage } from '../error-message'
import { loadPrinters } from '../printers'
import { removeLocalPackage } from '../registry/local'
import { isPluginId } from '../registry/local/b3-manifest'
import { runStoreUninstall } from './uninstall'

export interface LocalRemoveResult {
  // Each printer the plugin left, with the plugins still installed there afterwards.
  removedFrom: { printerId: string; nick: string; installedIds: string[] }[]
  failedOn: { printerId: string; nick: string; reason: string }[]
  // Why the package could not be deleted from this computer; null when it was, or was kept on purpose.
  packageError: string | null
}

// Several printers are removed from at once, and one refusing must not hide what happened on the others:
// the user is told exactly which printers changed, and the app refreshes the ones that did.
export function settleLocalRemove(
  uninstallFrom: string[],
  outcomes: PromiseSettledResult<string[]>[],
  nickOf: (printerId: string) => string,
): Omit<LocalRemoveResult, 'packageError'> {
  const settled = uninstallFrom.map((printerId, index) => ({ printerId, outcome: outcomes[index] }))
  const removedFrom = settled.flatMap(({ printerId, outcome }) =>
    outcome.status === 'fulfilled' ? [{ printerId, nick: nickOf(printerId), installedIds: outcome.value }] : [])
  const failedOn = settled.flatMap(({ printerId, outcome }) =>
    outcome.status === 'rejected' ? [{ printerId, nick: nickOf(printerId), reason: errorMessage(outcome.reason) }] : [])

  return { removedFrom, failedOn }
}

function deletePackage(pluginId: string): string | null {
  try {
    removeLocalPackage(pluginId)

    return null
  } catch (error) {
    return errorMessage(error)
  }
}

function printerNick(printerId: string): string {
  return loadPrinters().find((record) => record.id === printerId)?.nick ?? printerId
}

export async function runLocalRemove(win: BrowserWindow, pluginId: string, uninstallFrom: string[]): Promise<LocalRemoveResult> {
  if (!isPluginId(pluginId)) throw new Error('Invalid plugin id')
  const outcomes = await Promise.allSettled(uninstallFrom.map((printerId) => runStoreUninstall(win, printerId, pluginId)))
  const settled = settleLocalRemove(uninstallFrom, outcomes, printerNick)
  // The package stays on this computer while any printer still runs it from there, so a retry has
  // something to remove and that printer keeps a source for its plugin.
  const packageError = settled.failedOn.length === 0 ? deletePackage(pluginId) : null

  return { ...settled, packageError }
}
