// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

// The same text the daemon writes a setting as (user_vars.setting_as_text): a toggle's JSON true is
// the manifest's "true", and a missing value is an empty string. Main and the renderer both read
// defaults by this rule, so the values the renderer expects main to send are the ones main sends.
export function settingAsText(value: unknown): string {
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (value === null || value === undefined) return ''

  return String(value)
}

// A null default says nothing, as the daemon reads it (user_vars): the setting starts as one with no
// default. Main and the renderer both decide by this rule which defaults a manifest declares.
export function declaresDefault<Declared>(manifestDefault: Declared | null | undefined): manifestDefault is Declared {
  return manifestDefault !== undefined && manifestDefault !== null
}
