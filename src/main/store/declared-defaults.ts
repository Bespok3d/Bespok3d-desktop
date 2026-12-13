// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { MergedEntry } from '../registry/model'
import { isRecord } from '../is-record'
import type { PluginVars } from './vars-to-send'
import { PRINTER_NAME_DEFAULT, printerNameDefault } from './printer-name-default'
import { declaresDefault, settingAsText } from './setting-as-text'

function recordsIn(list: unknown): Record<string, unknown>[] {
  return Array.isArray(list) ? list.filter(isRecord) : []
}

function declaredVariables(entry: MergedEntry): Record<string, unknown>[] {
  return isRecord(entry.requires) ? recordsIn(entry.requires.variables) : []
}

function hasTextKey(field: Record<string, unknown>, keyName: string): boolean {
  return typeof field[keyName] === 'string'
}

// A required setting's default counts like any other: the form starts from it, so an install with no
// form gets the same value. The user is asked only for a required setting with no default.
function settingDefaults(entry: MergedEntry): PluginVars {
  const fields = recordsIn(entry.config).filter((field) => hasTextKey(field, 'key') && declaresDefault(field.default))

  return Object.fromEntries(fields.map((field) => [String(field.key), settingAsText(field.default)]))
}

// A setting that starts from the printer's name gets it over any fixed default, which the manifest
// keeps only for an app that does not know the word. A required setting gets it too, as the store
// form shows it.
function printerNameDefaults(entry: MergedEntry, printerName: string): PluginVars {
  if (printerName === '') return {}
  const fields = recordsIn(entry.config).filter((field) => hasTextKey(field, 'key') && field.defaultFrom === PRINTER_NAME_DEFAULT)

  const named = fields.map((field) => [String(field.key), printerNameDefault(field, printerName)])

  return Object.fromEntries(named.filter(([, value]) => value !== ''))
}

function variableDefaults(entry: MergedEntry): PluginVars {
  const variables = declaredVariables(entry).filter((variable) => hasTextKey(variable, 'name') && declaresDefault(variable.default))

  return Object.fromEntries(variables.map((variable) => [String(variable.name), settingAsText(variable.default)]))
}

// What the plugin's manifest says each setting is when nobody has said anything about it. A daemon from
// 0.16.0 on fills all but the printer-name ones in itself; an older one leaves some without a value (0.15
// skips a required setting's default) and the plugin refuses to install, so the app sends them. The
// rules are the daemon's own (with_declared_defaults); the printer's name is known only to the app.
export function declaredDefaults(entry: MergedEntry, printerName: string): PluginVars {
  return { ...settingDefaults(entry), ...variableDefaults(entry), ...printerNameDefaults(entry, printerName) }
}
