// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { InstallLog } from '@bespok3d/contract'
import type { PrinterRecord } from '../printers'
import { reconfigurePlugin } from '../daemon-client/client'
import { daemonGuardMessage } from '../daemon-client/guard'

// A refusal (a setting with no value, a print running) reaches the Config tab in the words an install
// refusal uses, never as the raw "daemon 409: {json}".
export async function reconfigureGuarded(
  record: PrinterRecord,
  pluginId: string,
  vars: Record<string, string>,
): Promise<InstallLog> {
  try {
    return await reconfigurePlugin(record, pluginId, vars)
  } catch (error) {
    const message = daemonGuardMessage(error)
    throw message ? new Error(message) : error
  }
}
