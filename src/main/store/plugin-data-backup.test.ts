// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import type { BrowserWindow } from 'electron'
import type { PrinterRecord } from '../printers'

vi.mock('electron', () => ({ dialog: { showSaveDialog: vi.fn() } }))
vi.mock('../daemon-client/status', () => ({ getManagedRecord: vi.fn() }))
vi.mock('../daemon-client/plugin-data-client', () => ({ fetchPluginDataArchive: vi.fn() }))

import { dialog } from 'electron'
import { savePluginDataBackup } from './plugin-data-backup'
import { getManagedRecord } from '../daemon-client/status'
import { fetchPluginDataArchive } from '../daemon-client/plugin-data-client'
import { DaemonHttpError } from '../daemon-client/transport'
import { BACKUP_NEEDS_NEWER_DAEMON } from './plugin-data-floor'

const win = {} as BrowserWindow
const archive = Buffer.from([0x1f, 0x8b, 0x08, 0x00, 0xff])
const OWNER_ONLY = 0o600

function onDaemon(daemonVersion: string): void {
  vi.mocked(getManagedRecord).mockReturnValue({ id: 'p1', daemonVersion } as PrinterRecord)
}

function userPicks(filePath: string | undefined): void {
  vi.mocked(dialog.showSaveDialog).mockResolvedValue({ canceled: filePath === undefined, filePath: filePath ?? '' })
}

function resetPrinter(): void {
  vi.mocked(fetchPluginDataArchive).mockReset().mockResolvedValue(archive)
  vi.mocked(dialog.showSaveDialog).mockReset()
  onDaemon('0.16.0')
}

// A fresh folder for each test to save into, removed after it.
function useSaveFolder(): { path: string } {
  const saveFolder = { path: '' }
  beforeEach(() => {
    saveFolder.path = mkdtempSync(join(tmpdir(), 'plugin-data-backup-'))
    resetPrinter()
  })
  afterEach(() => rmSync(saveFolder.path, { recursive: true, force: true }))

  return saveFolder
}

describe('backing up a plugin data to the user computer', () => {
  const saveFolder = useSaveFolder()

  it('writes the archive to the picked file, readable by the user alone', async () => {
    const backupFile = join(saveFolder.path, 'camera-data.tar.gz')
    userPicks(backupFile)

    await expect(savePluginDataBackup(win, 'p1', 'camera')).resolves.toBe(backupFile)
    expect(readFileSync(backupFile)).toEqual(archive)
    expect(statSync(backupFile).mode & 0o777).toBe(OWNER_ONLY)
    expect(dialog.showSaveDialog).toHaveBeenCalledWith(win, { defaultPath: 'camera-data.tar.gz' })
  })

  it('makes a file he overwrites readable by him alone too', async () => {
    const backupFile = join(saveFolder.path, 'old-backup.tar.gz')
    writeFileSync(backupFile, 'an older, longer backup', { mode: 0o644 })
    userPicks(backupFile)

    await savePluginDataBackup(win, 'p1', 'camera')

    expect(readFileSync(backupFile)).toEqual(archive)
    expect(statSync(backupFile).mode & 0o777).toBe(OWNER_ONLY)
  })

  it('saves nothing when he cancels', async () => {
    userPicks(undefined)

    await expect(savePluginDataBackup(win, 'p1', 'camera')).resolves.toBeNull()
  })
})

describe('a save that fails on his computer', () => {
  const saveFolder = useSaveFolder()

  it('keeps his older backup', async () => {
    const backupFile = join(saveFolder.path, 'old-backup.tar.gz')
    writeFileSync(backupFile, 'an older backup')
    chmodSync(saveFolder.path, 0o500)
    userPicks(backupFile)

    await expect(savePluginDataBackup(win, 'p1', 'camera')).rejects.toThrow()
    chmodSync(saveFolder.path, 0o700)
    expect(readFileSync(backupFile, 'utf8')).toBe('an older backup')
  })

  it('leaves nothing beside the target when it cannot be replaced', async () => {
    const backupFile = join(saveFolder.path, 'a-folder')
    mkdirSync(join(backupFile, 'inside'), { recursive: true })
    userPicks(backupFile)

    await expect(savePluginDataBackup(win, 'p1', 'camera')).rejects.toThrow()
    expect(readdirSync(saveFolder.path)).toEqual(['a-folder'])
  })
})

describe('a backup the printer cannot give', () => {
  beforeEach(resetPrinter)

  it('refuses on an older daemon without asking the printer', async () => {
    onDaemon('0.15.9')

    await expect(savePluginDataBackup(win, 'p1', 'camera')).rejects.toThrow(BACKUP_NEEDS_NEWER_DAEMON)
    expect(fetchPluginDataArchive).not.toHaveBeenCalled()
  })

  it.each([
    { error: 'no-data', sentence: 'camera keeps no data on this printer, so there is nothing to back up.' },
    { error: 'not-installed', sentence: 'camera is not installed on this printer, so there is nothing to back up.' },
  ])('says so in plain words when the daemon answers $error, before any file is picked', async ({ error, sentence }) => {
    vi.mocked(fetchPluginDataArchive).mockRejectedValue(new DaemonHttpError(404, { error, plugin_id: 'camera' }, 'daemon 404'))

    await expect(savePluginDataBackup(win, 'p1', 'camera')).rejects.toThrow(sentence)
    expect(dialog.showSaveDialog).not.toHaveBeenCalled()
  })

  it('passes on the daemon reason when the data is too large', async () => {
    const tooLarge = 'camera: its data is larger than 64 MB, too large to back up from the app'
    vi.mocked(fetchPluginDataArchive).mockRejectedValue(new DaemonHttpError(400, tooLarge, 'daemon 400'))

    await expect(savePluginDataBackup(win, 'p1', 'camera')).rejects.toThrow(tooLarge)
  })
})
