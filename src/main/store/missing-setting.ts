// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Marks a thrown message as the daemon refusing an install or a config save because a setting the
// plugin needs has no value, and reads the same refusal out of a batch row's reason. That is not a
// problem with the plugin and not a printer fault: the user has a value to fill in. Like
// malformed-package.ts this is kept import-free so the renderer (the install error modal, the Config
// tab and the batch results) can share the parser, and the setting names ride across Electron's IPC as
// JSON after it, since only the message string survives the main/renderer boundary.
export const MISSING_SETTING_PREFIX = 'MISSING_SETTING: '

// The daemon's code for this refusal: the `error` of a single install's or reconfigure's 409, and
// the start of a batch row's reason, which then carries the setting names as JSON.
export const MISSING_SETTING_CODE = 'missing_setting'
const BATCH_REASON_PREFIX = `${MISSING_SETTING_CODE}: `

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

// The names of the settings a batch row says the printer refused its plugin for. Null for any other
// reason, and for the English sentence a daemon before this code wrote, which then shows as written.
export function batchMissingSettings(reason: string): string[] | null {
  if (!reason.startsWith(BATCH_REASON_PREFIX)) return null

  return settingNames(reason.slice(BATCH_REASON_PREFIX.length))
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
