// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Marks a thrown message as the daemon refusing an install or a config save because a setting the
// plugin needs has no value. That is not a problem with the plugin and not a printer fault: the user
// has a value to fill in. Like malformed-package.ts this is kept import-free so the renderer (the
// install error modal and the Config tab) can share the parser, and the setting names ride across
// Electron's IPC as JSON after it, since only the message string survives the main/renderer boundary.
// The daemon's own spelling of the refusal (its 409 code, a batch row's reason) is not this marker: it
// lives in @bespok3d/contract, shared with the daemon.
export const MISSING_SETTING_PREFIX = 'MISSING_SETTING: '

export function missingSettingMessage(settings: readonly string[]): string {
  return `${MISSING_SETTING_PREFIX}${JSON.stringify(settings)}`
}

// The names of the settings the printer refused an install for, decoded from the JSON after the
// prefix. Null when the message is not a missing-setting refusal or its payload is unreadable, so the
// caller falls back to its generic failure copy.
export function missingSettings(message: string): string[] | null {
  const at = message.indexOf(MISSING_SETTING_PREFIX)
  if (at < 0) return null

  return settingNames(message.slice(at + MISSING_SETTING_PREFIX.length))
}

function settingNames(encoded: string): string[] | null {
  const parsed = tryParseJson(encoded)

  return Array.isArray(parsed) ? parsed.map(String) : null
}

function tryParseJson(encoded: string): unknown {
  try {
    return JSON.parse(encoded)
  } catch {
    return null
  }
}
