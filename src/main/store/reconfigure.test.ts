// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { MISSING_SETTING_CODE } from '@bespok3d/contract'
import { describe, it, expect, vi } from 'vitest'
import type { PrinterRecord } from '../printers'

// The real client pulls in Electron; the guard only needs its error class, which the transport owns.
vi.mock('../daemon-client/client', async () => ({
  DaemonHttpError: (await import('../daemon-client/transport')).DaemonHttpError,
  reconfigurePlugin: vi.fn(),
}))

import { reconfigurePlugin } from '../daemon-client/client'
import { DaemonHttpError } from '../daemon-client/transport'
import { reconfigureGuarded } from './reconfigure'
import { missingSettings } from './missing-setting'

const PRINTER = { id: 'printer-1' } as PrinterRecord

describe('reconfigureGuarded', () => {
  // A config save refused for a setting with no value showed the raw "daemon 409: {json}".
  it('turns a missing-setting refusal into the settings the printer asked a value for', async () => {
    vi.mocked(reconfigurePlugin).mockRejectedValue(
      new DaemonHttpError(409, { error: MISSING_SETTING_CODE, plugin_id: 'spoolman', missing: ['SPOOLMAN_SERVER'] }, 'daemon 409'),
    )

    const failure = await reconfigureGuarded(PRINTER, 'spoolman', {}).catch((error: Error) => error.message)

    expect(missingSettings(String(failure))).toEqual(['SPOOLMAN_SERVER'])
  })

  it('lets any other failure through as it came', async () => {
    const unanswered = new Error('connect ETIMEDOUT')
    vi.mocked(reconfigurePlugin).mockRejectedValue(unanswered)

    await expect(reconfigureGuarded(PRINTER, 'spoolman', {})).rejects.toBe(unanswered)
  })
})
