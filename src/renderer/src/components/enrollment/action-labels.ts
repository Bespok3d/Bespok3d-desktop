// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EnrollMode } from './index'

// The button that starts each SSH op, on the go-ahead screen and on the credentials form.
export const ACTION_LABELS: Partial<Record<EnrollMode, string>> = {
  'update-daemon': 'Update',
  'update-jinni': 'Update adapter',
  'repair': 'Repair daemon',
  'deactivate': 'Deactivate',
  'reactivate': 'Reactivate',
  'uninstall': 'Remove Bespok3d',
  'uninstall-with-data': 'Remove Bespok3d',
  'reboot': 'Restart the printer',
}
