// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The plugin config-field types: what a manifest's `config[]` declares, passed through the
// index untouched and consumed by the store's config forms. Split from types.ts by concern.
import type { PlainSettingValue } from '@bespok3d/contract'
import { isPlainSettingValue, isRequiredSetting, settingAsText } from '@bespok3d/contract'
import { PRINTER_NAME_DEFAULT } from '../../../main/store/printer-name-default'
import type { HOSTNAME_TYPE } from '../../../main/store/hostname-label'

// 'address' is a host and a port; 'url' is a whole address, protocol and all, kept exactly as typed
// because the service may live behind a name and a certificate. A manifest asks for 'url' outright:
// it is what the plugin writes to the printer, so only the plugin knows its own side accepts one.
// 'hostname' is the name the printer takes on a network, shown as the network will write it.
export type PluginConfigType = 'text' | 'number' | 'select' | 'toggle' | 'http-port' | 'address' | 'url' | typeof HOSTNAME_TYPE

// Which scope a config value sensibly lives in: shared across every printer, or one value per
// printer. A manifest declares it per field as a HINT (it presets the scope control, never locks
// it). Required on the domain type: legacy manifests get an explicit 'global' stamped at the one
// wire boundary (withExplicitScope, called by entryToPlugin), so absence never propagates past it.
export type PluginConfigScope = 'global' | 'printer'

// The setting that holds the port of a host field, for a plugin that keeps the two apart: the plugin
// joins them itself, so the host field must not carry a port of its own.
export interface PortSetting {
  key: string
  default?: string
}

export interface PluginConfigField {
  key: string
  label: string
  type: PluginConfigType
  scope: PluginConfigScope
  options?: string[]
  default?: string
  placeholder?: string
  hint?: string
  required?: boolean
  userEditable?: boolean
  onValue?: string
  offValue?: string
  // Starts the setting from the name this computer gave the printer instead of `default`, which
  // stays for an app too old to know the word (resolved by pluginWithPrinterName).
  defaultFrom?: typeof PRINTER_NAME_DEFAULT
  // Added after the printer's name in that default ("-printer"); a 'hostname' field then tidies the whole.
  defaultSuffix?: string
  portSetting?: PortSetting
  // A password, an API key: the field masks what is typed and what is shown back (see masksValue).
  secret?: boolean
}

// A toggle or a list of options has nothing to hide, so `secret` masks only a typed value; the edit
// input and the shown row both ask here, so they never disagree.
export function masksValue(field: PluginConfigField): boolean {
  return field.secret === true && field.type !== 'toggle' && field.type !== 'select'
}

// A toggle saves the text its manifest names for on and off ("1" and "0", say); a manifest that names
// none saves "true" and "false".
export function toggleOnValue(field: PluginConfigField): string {
  return field.onValue ?? 'true'
}

export function toggleOffValue(field: PluginConfigField): string {
  return field.offValue ?? 'false'
}

// The wire shape of a config field as an index entry carries it: `scope` stays optional there
// because published manifests predate the key, and `required`, `default` and the switch's on and off
// values are whatever the manifest wrote, a number or true/false included. Normalized to the strict
// domain shape below, where each of those values is text.
export type IndexConfigField = Omit<PluginConfigField, 'scope' | 'portSetting' | 'required' | 'default' | 'onValue' | 'offValue'> & {
  scope?: PluginConfigScope
  required?: unknown
  default?: PlainSettingValue | null
  onValue?: PlainSettingValue | null
  offValue?: PlainSettingValue | null
}

// Published manifests declare a server address as plain 'text', and a released plugin cannot be
// edited from here, so the key endings we actually ship are what marks a field as an address. '_URL'
// is left out on purpose: an Apprise URL is a whole URL by design and cleaning it would break it.
const ADDRESS_KEY_ENDINGS = ['_SERVER', '_HOST', '_ADDRESS']

function addressKeyEnding(key: string): string | undefined {
  return ADDRESS_KEY_ENDINGS.find((ending) => key.toUpperCase().endsWith(ending))
}

function isAddressKey(key: string): boolean {
  return addressKeyEnding(key) !== undefined
}

// The port setting that goes with an address field, found the same way the address itself is: by the
// key a released manifest already ships, PANDA_HOST beside PANDA_PORT.
function portSettingOf(field: PluginConfigField, fields: PluginConfigField[]): PortSetting | undefined {
  const ending = addressKeyEnding(field.key)
  if (field.type !== 'address' || !ending) return undefined
  const portKey = `${field.key.slice(0, -ending.length)}_PORT`.toUpperCase()
  const portField = fields.find((candidate) => candidate.key.toUpperCase() === portKey)

  if (!portField) return undefined

  return { key: portField.key, default: portField.default }
}

// Set from the list every time, so a manifest cannot pair a field the list itself does not pair.
function withPortSetting(field: PluginConfigField, fields: PluginConfigField[]): PluginConfigField {
  return { ...field, portSetting: portSettingOf(field, fields) }
}

function domainType(wireField: IndexConfigField): PluginConfigType {
  if (wireField.type === 'text' && isAddressKey(wireField.key)) return 'address'

  return wireField.type
}

// A setting that starts from the printer's name is one value per printer unless the manifest says
// otherwise: saved for every printer, the first printer's name would follow the plugin onto the rest.
function implicitScope(wireField: IndexConfigField): PluginConfigScope {
  return wireField.defaultFrom === PRINTER_NAME_DEFAULT ? 'printer' : 'global'
}

function requiredMark(requiredMarker: unknown): Pick<PluginConfigField, 'required'> {
  return isRequiredSetting({ required: requiredMarker }) ? { required: true } : {}
}

// A value the manifest declares, as the text the form shows and saves; anything else declares nothing.
export function declaredText<Key extends 'default' | 'onValue' | 'offValue'>(key: Key, declared: unknown): Partial<Record<Key, string>> {
  return isPlainSettingValue(declared) ? ({ [key]: settingAsText(declared) } as Partial<Record<Key, string>>) : {}
}

export function withExplicitScope(wireField: IndexConfigField): PluginConfigField {
  const { required: requiredMarker, default: wireDefault, onValue: wireOnValue, offValue: wireOffValue, ...plainField } = wireField
  const scope = wireField.scope ?? implicitScope(wireField)
  const declaredTexts = { ...declaredText('default', wireDefault), ...declaredText('onValue', wireOnValue), ...declaredText('offValue', wireOffValue) }

  return { ...plainField, ...requiredMark(requiredMarker), ...declaredTexts, scope, type: domainType(wireField) }
}

// A manifest's whole config list in the domain shape: each field on its own, then each address field
// told about the port setting beside it, which only the whole list knows.
export function domainConfig(wireFields: IndexConfigField[] | undefined): PluginConfigField[] | undefined {
  if (!wireFields) return undefined
  const fields = wireFields.map(withExplicitScope)

  return fields.map((field) => withPortSetting(field, fields))
}

// A manifest's `requires.variables` entry as an index carries it: what the printer refuses to install
// without. data/setting-fields.ts folds these into the config fields the forms ask for.
export interface IndexVariable {
  name: string
  description?: string
  required?: unknown
  default?: string | number | boolean | null
  secret?: boolean
}

// The settings the printer asked a value for, each named by the label its form shows; a name the
// plugin gives no form field keeps its own.
export function settingLabels(fields: readonly PluginConfigField[] | undefined, settingNames: readonly string[]): string {
  return settingNames.map((settingName) => settingLabel(fields, settingName)).join(', ')
}

function settingLabel(fields: readonly PluginConfigField[] | undefined, settingName: string): string {
  return fields?.find((field) => field.key === settingName)?.label ?? settingName
}
