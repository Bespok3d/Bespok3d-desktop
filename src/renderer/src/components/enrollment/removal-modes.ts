// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EnrollMode } from './index'

// Removing Bespok3d, with or without the user's settings and data: both take Bespok3d off the printer
// and forget it in the app; the second also has the printer remove its Bespok3d config folder.
const REMOVAL_MODES: ReadonlySet<EnrollMode> = new Set<EnrollMode>(['uninstall', 'uninstall-with-data'])

export function isRemovalMode(mode: EnrollMode): boolean {
  return REMOVAL_MODES.has(mode)
}

// What each removal does, said before the user goes ahead.
export const REMOVAL_EXPLANATIONS: Partial<Record<EnrollMode, string>> = {
  'uninstall': 'Every plugin is uninstalled and the Bespok3d workspace is removed. The printer restarts and goes back to how it came.',
  'uninstall-with-data': 'Every plugin is uninstalled and the Bespok3d workspace is removed, with its settings, plugin data and your own config files in the Bespok3d folder. The printer restarts and goes back to how it came.',
}
