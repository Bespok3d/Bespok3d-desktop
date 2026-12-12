// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PluginConfigResult } from '@bespok3d/contract'
import type { PluginConfigField } from '../../../data/types'
import { typeDefault } from '../../../data/plugin-vars'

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
      configText(saved?.[field.key] ?? field.default ?? typeDefault(field)),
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

function userCanSet(field: PluginConfigField): boolean {
  return field.userEditable !== false
}

// The settings a form asks the user for: every one they may set.
export function askableSettings(fields: PluginConfigField[] | undefined): PluginConfigField[] {
  return (fields ?? []).filter(userCanSet)
}

// The settings a plugin cannot go to the printer without, among those the user may set.
export function requiredSettings(fields: PluginConfigField[] | undefined): PluginConfigField[] {
  return askableSettings(fields).filter((field) => field.required === true)
}

// The settings a new version added that the user may leave as they come: the "good news" of an update.
export function newOptionalSettings(newSettings: PluginConfigField[]): PluginConfigField[] {
  return newSettings.filter((field) => field.required !== true)
}

// The printer saves a value for a required setting and for one with a default (the daemon fills
// declared defaults in), but an optional setting with no default only when the user typed one. So a
// missing value means "never seen" only for the first two.
function printerAlwaysHolds(field: PluginConfigField): boolean {
  return field.required === true || field.default !== undefined
}

// A setting the installed version does not declare is one a newer version added. A daemon older than
// that list (or one that cannot read the installed manifest) gives none, so the values it holds stand
// in: it holds one for every setting its last install knew that it always holds a value for.
function isAddedSetting(field: PluginConfigField, printerHeld: PluginConfigResult): boolean {
  if (printerHeld.declared_settings) return !printerHeld.declared_settings.includes(field.key)

  return printerAlwaysHolds(field) && !(field.key in printerHeld.vars)
}

// The settings the user has never been shown for this plugin on this printer. A fresh install has
// shown none of them; an installed plugin has shown all but those a newer version added. With no word
// from the printer on what it holds, none is counted.
export function unseenSettings(fields: PluginConfigField[] | undefined, installed: boolean, printerHeld?: PluginConfigResult): PluginConfigField[] {
  const askable = askableSettings(fields)
  if (!installed) return askable
  if (!printerHeld) return []

  return askable.filter((field) => isAddedSetting(field, printerHeld))
}
