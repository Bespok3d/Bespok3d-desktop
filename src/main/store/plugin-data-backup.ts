// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { dialog, type BrowserWindow } from 'electron'
import { mkdtemp, rename, rm, writeFile } from 'fs/promises'
import { basename, dirname, join } from 'path'
import type { PrinterRecord } from '../printers'
import { getManagedRecord } from '../daemon-client/status'
import { fetchPluginDataArchive } from '../daemon-client/plugin-data-client'
import { DaemonHttpError } from '../daemon-client/transport'
import { daemonGuardMessage } from '../daemon-client/guard'
import { isRecord } from '../is-record'
import { BACKUP_NEEDS_NEWER_DAEMON, daemonHandlesPluginData } from './plugin-data-floor'

const OWNER_ONLY = 0o600

// The daemon's 404 says which of the two it is; any other 404 is passed on as it came.
const NOTHING_TO_BACK_UP: Readonly<Record<string, string>> = {
  'no-data': '{plugin} keeps no data on this printer, so there is nothing to back up.',
  'not-installed': '{plugin} is not installed on this printer, so there is nothing to back up.',
}

function notFoundReason(failure: unknown): string | null {
  if (!(failure instanceof DaemonHttpError) || failure.statusCode !== 404) return null

  return isRecord(failure.detail) && typeof failure.detail.error === 'string' ? failure.detail.error : null
}

function backupFailureMessage(failure: unknown, pluginId: string): string | null {
  const reason = notFoundReason(failure)
  if (reason !== null && Object.hasOwn(NOTHING_TO_BACK_UP, reason)) return NOTHING_TO_BACK_UP[reason].replace('{plugin}', pluginId)

  return daemonGuardMessage(failure)
}

async function fetchArchive(record: PrinterRecord, pluginId: string): Promise<Buffer> {
  try {
    return await fetchPluginDataArchive(record, pluginId)
  } catch (failure) {
    const message = backupFailureMessage(failure, pluginId)
    throw message ? new Error(message) : failure
  }
}

// The archive carries the plugin's secrets, so it is written only inside the folder the user picked,
// readable by him alone. It lands in a private folder beside the target first and is moved over the
// target only once whole, so a failed save never destroys an older backup with the same name. The
// private folder goes away whether the save worked or not.
async function writeOwnerOnlyFile(filePath: string, archive: Buffer): Promise<void> {
  const stagingFolder = await mkdtemp(join(dirname(filePath), '.backup-'))
  try {
    const stagedFile = join(stagingFolder, basename(filePath))
    await writeFile(stagedFile, archive, { mode: OWNER_ONLY })
    await rename(stagedFile, filePath)
  } finally {
    await rm(stagingFolder, { recursive: true, force: true })
  }
}

// The archive is fetched before the save dialog opens, so a plugin with nothing to back up is told at
// once instead of after the user picked a file. Returns the file saved, or null when he cancelled.
export async function savePluginDataBackup(win: BrowserWindow, printerId: string, pluginId: string): Promise<string | null> {
  const record = getManagedRecord(printerId)
  if (!daemonHandlesPluginData(record.daemonVersion)) throw new Error(BACKUP_NEEDS_NEWER_DAEMON)
  const archive = await fetchArchive(record, pluginId)
  const picked = await dialog.showSaveDialog(win, { defaultPath: `${pluginId}-data.tar.gz` })
  if (picked.canceled || !picked.filePath) return null
  await writeOwnerOnlyFile(picked.filePath, archive)

  return picked.filePath
}
