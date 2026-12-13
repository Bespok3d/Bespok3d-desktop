// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { PrinterRecord } from '../printers'
import type { MergedEntry } from '../registry/model'

vi.mock('../daemon-client/client', () => ({ fetchPluginConfig: vi.fn() }))
vi.mock('../daemon-client/status', () => ({ DAEMON_QUERY_TIMEOUT_MS: 8000 }))

import { fetchPluginConfig } from '../daemon-client/client'
import { DaemonHttpError } from '../daemon-client/transport'
import { withPrinterVars } from './printer-vars'
import type { PluginVars } from './vars-to-send'
import { printerSettingsUnreadMessage } from './settings-unread'

const PRINTER = { id: 'printer-1', ip: '203.0.113.7', nick: '' } as PrinterRecord
const CAMERA_ENTRY = { name: 'camera', version: '0.2.0', config: [] } as unknown as MergedEntry
const SAVED = { PORT: '8080' }
const SERVICE_RESTARTING = Object.assign(new Error('connect ECONNREFUSED 203.0.113.7:4269'), { code: 'ECONNREFUSED' })
const PRINTER_FAILED = new DaemonHttpError(500, 'Internal Server Error', 'daemon 500: Internal Server Error')
const PRINTER_SILENT = new Error('daemon request timed out')
const PRINTER_REFUSED = new DaemonHttpError(409, 'outside the plugin root', 'daemon 409: outside the plugin root')

function cameraWithPrinterVars() {
  const cameraRequest: { pluginId: string; vars?: PluginVars } = { pluginId: 'camera' }

  return withPrinterVars(PRINTER, cameraRequest, CAMERA_ENTRY)
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers()
})

afterEach(() => vi.useRealTimers())

describe('a printer that hiccups while it is asked for the settings it keeps', () => {
  it('sends the saved settings once its restarting service answers again', async () => {
    vi.mocked(fetchPluginConfig).mockRejectedValueOnce(SERVICE_RESTARTING).mockResolvedValueOnce(SAVED)

    const request = cameraWithPrinterVars()
    await vi.runAllTimersAsync()

    expect((await request).vars).toEqual(SAVED)
  })

  it('sends the saved settings once the printer gets past a failure of its own', async () => {
    vi.mocked(fetchPluginConfig).mockRejectedValueOnce(PRINTER_FAILED).mockResolvedValueOnce(SAVED)

    const request = cameraWithPrinterVars()
    await vi.runAllTimersAsync()

    expect((await request).vars).toEqual(SAVED)
  })
})

describe('a printer that keeps failing to say the settings it keeps', () => {
  it('refuses the plugin and says why once the daemon has stayed down for 30 seconds', async () => {
    vi.mocked(fetchPluginConfig).mockRejectedValue(SERVICE_RESTARTING)
    const startedAt = Date.now()

    const refused = expect(cameraWithPrinterVars()).rejects.toThrow(printerSettingsUnreadMessage('camera', SERVICE_RESTARTING.message))
    await vi.runAllTimersAsync()

    await refused
    expect(Date.now() - startedAt).toBe(30_000)
    expect(fetchPluginConfig).toHaveBeenCalledTimes(16)
  })

  it('still sends the saved settings when the daemon takes 20 seconds to restart', async () => {
    const restartBeganAt = Date.now()
    vi.mocked(fetchPluginConfig).mockImplementation(async () => {
      if (Date.now() - restartBeganAt < 20_000) throw SERVICE_RESTARTING

      return SAVED
    })

    const request = cameraWithPrinterVars()
    await vi.runAllTimersAsync()

    expect((await request).vars).toEqual(SAVED)
  })

  it('refuses the plugin at once when the printer stays silent, having already waited it out', async () => {
    vi.mocked(fetchPluginConfig).mockRejectedValue(PRINTER_SILENT)

    await expect(cameraWithPrinterVars()).rejects.toThrow(printerSettingsUnreadMessage('camera', PRINTER_SILENT.message))
    expect(fetchPluginConfig).toHaveBeenCalledTimes(1)
  })

  it('refuses the plugin at once when the printer answers with a refusal', async () => {
    vi.mocked(fetchPluginConfig).mockRejectedValue(PRINTER_REFUSED)

    await expect(cameraWithPrinterVars()).rejects.toThrow(printerSettingsUnreadMessage('camera', PRINTER_REFUSED.message))
    expect(fetchPluginConfig).toHaveBeenCalledTimes(1)
  })
})
