// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A plugin declares its settings in two places: `config[]` is the form it wants shown, and
// `requires.variables` is what the printer refuses to install without. The store asks for both, so
// they are folded into one list of fields here, at the wire boundary, and every form reads that list.
import type { IndexConfigField, IndexVariable, PluginConfigField } from './plugin-config'
import { marksRequired, withExplicitScope, withPortSettings } from './plugin-config'
import { declaresDefault, settingAsText } from '../../../main/store/setting-as-text'

// The variables arrive unchecked from a package or a list; one with no name cannot be asked or saved.
function isNamedVariable(variable: IndexVariable): boolean {
  return typeof variable?.name === 'string' && variable.name.trim() !== ''
}

function withDemandsFrom(byName: Map<string, IndexVariable>, field: PluginConfigField): PluginConfigField {
  return withVariableDemands(field, byName.get(field.key))
}

function variablesByName(variables: IndexVariable[]): Map<string, IndexVariable> {
  return new Map(variables.map((variable) => [variable.name, variable]))
}

// The default the variable declares wins over the config entry's, as main and the daemon apply it
// (declaredDefaults), so the form starts from the value an install with no form would get. A null
// default declares nothing, so the config entry's stands.
function variableDefault(variable: IndexVariable): Pick<PluginConfigField, 'default'> {
  return declaresDefault(variable.default) ? { default: settingAsText(variable.default) } : {}
}

// The printer refuses an install without a required variable, so its field is required on the form
// even when the config entry forgot to say so; a secret on either side masks the field. A config entry
// with no help line of its own takes the manifest's description, so every setting shown is explained.
function withVariableDemands(field: PluginConfigField, variable: IndexVariable | undefined): PluginConfigField {
  if (!variable) return field
  const required = field.required === true || marksRequired(variable.required)
  const secret = field.secret === true || variable.secret === true
  const hint = field.hint ?? variable.description

  return { ...field, ...variableDefault(variable), ...(required ? { required } : {}), ...(secret ? { secret } : {}), ...(hint ? { hint } : {}) }
}

// A variable with no config entry still has to be asked: a plain text field named after it, with the
// manifest's description as its help line.
function variableAsField(variable: IndexVariable): PluginConfigField {
  const wireField: IndexConfigField = {
    key: variable.name,
    label: variable.name,
    type: 'text',
    ...variableDefault(variable),
    ...(variable.description ? { hint: variable.description } : {}),
    required: variable.required,
    ...(variable.secret ? { secret: true } : {}),
  }

  return withExplicitScope(wireField)
}

export function settingFields(
  config: IndexConfigField[] | undefined,
  variables: IndexVariable[] | undefined,
): PluginConfigField[] | undefined {
  const declaredVariables = (variables ?? []).filter(isNamedVariable)
  if (!config && declaredVariables.length === 0) return undefined
  const byName = variablesByName(declaredVariables)
  const configFields = (config ?? []).map(withExplicitScope).map((field) => withDemandsFrom(byName, field))
  const configKeys = new Set(configFields.map((field) => field.key))
  const variableOnlyFields = declaredVariables.filter((variable) => !configKeys.has(variable.name)).map(variableAsField)

  // Paired over the whole list once the variable defaults are in, so a host field finds its port field
  // wherever the plugin declared it, and falls back to the port that field shows.
  return withPortSettings([...configFields, ...variableOnlyFields])
}
