// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Plugin } from '../../data/types'
import type { PluginConfigField } from '../../data/plugin-config'
import type { CapturedPluginValues } from './select/batch-install'
import { typeDefault } from '../../data/plugin-vars'

// Per arriving plugin, the setting names the plugin it replaces may fill in.
export type SettingsToCarry = Record<string, string[]>

// A setting the user never gave a value for, saved in this app or changed in the install form: the
// arriving plugin would get its manifest default, while the leaving plugin may run a value the user
// set on the printer. A given value counts even when it equals the default, because the spec alone
// cannot tell the two apart. A field with no default is shown at its type's own default (a toggle off,
// a select on its first option), so that value counts as a default too. Only the setting names the
// arriving plugin declares, because the printer keeps any name it is sent.
function fallsBackToDefault(field: PluginConfigField, sentValue: string | undefined, givenVars: Record<string, string>): boolean {
  const shownDefault = field.default ?? typeDefault(field)

  return givenVars[field.key] === undefined && (sentValue ?? shownDefault) === shownDefault
}

function defaultedSettingNames(plugin: Plugin | undefined, spec: PluginUpdateSpec, givenVars: Record<string, string>): string[] {
  return (plugin?.config ?? [])
    .filter((field) => fallsBackToDefault(field, spec.vars?.[field.key], givenVars))
    .map((field) => field.key)
}

export function settingsToCarry(plugins: Plugin[], specs: PluginUpdateSpec[], savedVars: Record<string, string>, captured: CapturedPluginValues = {}): SettingsToCarry {
  return Object.fromEntries(specs.map((spec) => [
    spec.pluginId,
    defaultedSettingNames(plugins.find((plugin) => plugin.id === spec.pluginId), spec, { ...savedVars, ...captured[spec.pluginId] }),
  ]))
}

export function carriesNoSettings(carry: SettingsToCarry): boolean {
  return Object.values(carry).every((settingNames) => settingNames.length === 0)
}

function inheritedValues(settingNames: string[], leavingVars: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    settingNames
      .map((settingName) => [settingName, leavingVars[settingName] ?? ''])
      .filter(([, value]) => value !== ''),
  )
}

// The arriving specs with the leaving plugin's running values put in where they would otherwise get
// a default. A value the user gave keeps winning, and a name the arriving plugin does not declare is
// never sent.
export function withLeavingSettings(specs: PluginUpdateSpec[], carry: SettingsToCarry, leavingVars: Record<string, string>): PluginUpdateSpec[] {
  return specs.map((spec) => {
    const inherited = inheritedValues(carry[spec.pluginId] ?? [], leavingVars)
    if (Object.keys(inherited).length === 0) return spec

    return { ...spec, vars: { ...spec.vars, ...inherited } }
  })
}
