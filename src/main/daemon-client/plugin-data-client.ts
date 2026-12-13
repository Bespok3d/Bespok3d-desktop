// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PrinterRecord } from '../printers'
import { doRequestBytes, LONG_OP_TIMEOUT_MS } from './transport'

// One plugin's own data folders, packed by the printer into a gzipped tar. It carries the plugin's
// secrets, so it stays bytes in memory: never decoded to text, never logged.
export function fetchPluginDataArchive(record: PrinterRecord, pluginId: string): Promise<Buffer> {
  return doRequestBytes(record, `/plugins/${encodeURIComponent(pluginId)}/data-archive`, LONG_OP_TIMEOUT_MS)
}
