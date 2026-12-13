// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { BrowserWindow } from 'electron'
import type { PrinterRecord } from '../printers'

vi.mock('../printers', () => ({ updatePrinter: vi.fn() }))
vi.mock('./progress', () => ({ sendProgress: vi.fn() }))
vi.mock('../daemon-client/client', () => ({ fetchCapabilities: vi.fn(async () => ({})), uninstallPlugin: vi.fn(async () => ['camera']), uninstallBatch: vi.fn() }))
vi.mock('../daemon-client/status', () => ({ getManagedRecord: vi.fn(), parseCaps: () => ({ installedIds: [] }), DAEMON_QUERY_TIMEOUT_MS: 8000 }))

import { runStoreUninstall } from './uninstall'
import { uninstallPlugin } from '../daemon-client/client'
import { getManagedRecord } from '../daemon-client/status'
import { ERASE_NEEDS_NEWER_DAEMON } from './plugin-data-floor'

const win = {} as BrowserWindow

function onDaemon(daemonVersion: string | undefined): void {
  vi.mocked(getManagedRecord).mockReturnValue({ id: 'p1', daemonVersion } as PrinterRecord)
}

describe('erasing a plugin data on removal', () => {
  beforeEach(() => vi.mocked(uninstallPlugin).mockClear())

  it('passes the erase choice to a daemon that knows it', async () => {
    onDaemon('0.16.0')
    await runStoreUninstall(win, 'p1', 'camera', false, true)

    expect(uninstallPlugin).toHaveBeenCalledWith(expect.anything(), 'camera', false, true)
  })

  it.each(['0.15.9', undefined, 'unknown'])('refuses on daemon %s, which would keep the data without a word', async (daemonVersion) => {
    onDaemon(daemonVersion)

    await expect(runStoreUninstall(win, 'p1', 'camera', false, true)).rejects.toThrow(ERASE_NEEDS_NEWER_DAEMON)
    expect(uninstallPlugin).not.toHaveBeenCalled()
  })

  it('still removes a plugin on an older daemon when the data is kept', async () => {
    onDaemon('0.15.9')
    await runStoreUninstall(win, 'p1', 'camera')

    expect(uninstallPlugin).toHaveBeenCalledWith(expect.anything(), 'camera', undefined, undefined)
  })
})
