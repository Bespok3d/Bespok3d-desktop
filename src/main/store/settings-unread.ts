// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { literalPatternSource } from '../regexp-literal'

// Why a plugin was not sent when the printer would not say which settings it keeps for it. It imports
// nothing but a leaf because the renderer reads the sentence back, to answer it in the user's language.
const PRINTER_SETTINGS_UNREAD = 'The printer did not say which settings it keeps for'

// Found anywhere in a text: Electron's IPC wrapping or a dependency's name can stand in front of it.
const UNREAD_PLUGIN = new RegExp(`${literalPatternSource(PRINTER_SETTINGS_UNREAD)} "([^"]+)"`)

export function printerSettingsUnreadMessage(pluginId: string, printerWords: string): string {
  return `${PRINTER_SETTINGS_UNREAD} "${pluginId}", so it was not sent (${printerWords})`
}

// The plugin a text says the printer kept its settings quiet about, or null when it says no such thing.
export function settingsUnreadPluginOf(text: string): string | null {
  return UNREAD_PLUGIN.exec(text)?.[1] ?? null
}
