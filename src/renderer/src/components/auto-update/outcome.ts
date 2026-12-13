// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

// What one automatic update ended in. The notification center turns each one into a notice.
export interface AutoUpdateOutcome {
  printerId: string
  pluginId: string
  version: string
  ok: boolean
  error?: string
}
