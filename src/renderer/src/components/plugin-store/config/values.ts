// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PluginConfigField } from '../../../data/types'
import { startingSettingText } from '@bespok3d/contract'

// A field the form draws; `isNew` marks a setting the installed plugin's new version added.
export type ConfiguredField = PluginConfigField & { isNew?: boolean }

// A manifest is JSON and a printer reports its saved vars as JSON, so a `number` or `toggle` field
// arrives carrying a real number or boolean however the string type below reads. Every screen that
// reads a config value treats it as text, so the value is made text HERE, at the one door all of
// them enter by, rather than at each of the four that would otherwise have to remember.
function configText(rawValue: unknown): string {
  return typeof rawValue === 'string' ? rawValue : String(rawValue)
}

// A complete value per field: the saved/known value when present, else the field default, else the
// type default. Used to seed install forms and edit drafts, so a partial known map still yields a
// complete set of vars to send.
export function initialConfigValues(
  fields: PluginConfigField[],
  saved: Record<string, string> | undefined,
): Record<string, string> {
  return Object.fromEntries(
    fields.map((field) => [
      field.key,
      configText(saved?.[field.key] ?? startingSettingText(field)),
    ]),
  )
}

export function configComplete(fields: PluginConfigField[], values: Record<string, string>): boolean {
  return fields.every((field) => !field.required || (values[field.key] ?? '').trim().length > 0)
}

// Human-readable labels of the required fields still left empty, for the "why is Install blocked" note.
export function missingRequiredFields(fields: PluginConfigField[], values: Record<string, string>): string[] {
  return fields.filter((field) => field.required && (values[field.key] ?? '').trim().length === 0).map((field) => field.label)
}

// What an Update of an installed plugin sends from its form: the values the user saved or changed
// there, and the value of each setting the new version added, which the update showed them. Any other
// value the form only shows as its seed default stays out, so the printer keeps the setting it already
// runs instead of having it overwritten by the manifest default.
export function userGivenValues(
  formValues: Record<string, string>,
  seedValues: Record<string, string>,
  saved: Record<string, string> | undefined,
  newSettingKeys: string[] = [],
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(formValues).filter(([key, value]) => saved?.[key] !== undefined || value !== seedValues[key] || newSettingKeys.includes(key)),
  )
}

// A setting its plugin locks is still asked for until the printer holds a value for it: the printer
// refuses a required one it was never given. A blank value counts as none, as the printer counts it.
// With no word from the printer on what it holds, an installed plugin's locked setting stays locked.
export function settingLocked(field: PluginConfigField, installed: boolean, printerHeldValues: Record<string, string> | undefined): boolean {
  if (!installed || field.userEditable !== false) return false
  if (!printerHeldValues) return true

  return (printerHeldValues[field.key] ?? '').trim().length > 0
}

// The settings a plugin cannot go to the printer without.
export function requiredSettings(fields: PluginConfigField[] | undefined): PluginConfigField[] {
  return (fields ?? []).filter((field) => field.required === true)
}

// The settings a new version added that the user may leave as they come: the "good news" of an update.
// A required one stays out even with a default: the note calls these options, and the form marks a
// required field as one the plugin needs, already filled in when it has a default.
export function newOptionalSettings(newSettings: PluginConfigField[]): PluginConfigField[] {
  return newSettings.filter((field) => field.required !== true)
}

// The printer saves a value for a required setting and for one with a default (the daemon fills
// declared defaults in), but an optional setting with no default only when the user typed one. So a
// missing value means "never seen" only for the first two.
function printerAlwaysHolds(field: PluginConfigField): boolean {
  return field.required === true || field.default !== undefined
}

// The settings the user has never been shown for this plugin on this printer. A fresh install has
// shown none of them. An installed plugin holds a value for every such setting its last install knew,
// so one with no value held is a setting a newer version added. With no word from the printer on what
// it holds, none is counted.
export function unseenSettings(fields: PluginConfigField[] | undefined, installed: boolean, heldValues?: Record<string, string>): PluginConfigField[] {
  const settings = fields ?? []
  if (!installed) return settings
  if (!heldValues) return []

  return settings.filter((field) => printerAlwaysHolds(field) && !(field.key in heldValues))
}
