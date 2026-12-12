// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PluginConfigField } from '../../../data/types'
import { toggleOffValue, toggleOnValue } from '../../../data/plugin-config'
import { Toggle } from '../../common/Toggle'
import { AddressField } from './address-field'
import { UrlField } from './url-field'

// `formValues` are the plugin's other settings as the form holds them, for a field whose check
// depends on one of them (a host tried at the plugin's own port setting).
export function FieldInput({ field, value, formValues, onChange }: {
  field: PluginConfigField; value: string; formValues: Record<string, string>; onChange: (next: string) => void
}) {
  if (field.type === 'toggle') {
    return <Toggle on={value === toggleOnValue(field)} onChange={(next) => onChange(next ? toggleOnValue(field) : toggleOffValue(field))} />
  }
  if (field.type === 'select') {
    return (
      <select className="config-select" value={value} onChange={(event) => onChange(event.target.value)}>
        {(field.options ?? []).map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    )
  }
  if (field.type === 'address') return <AddressField field={field} value={value} formValues={formValues} onChange={onChange} />
  if (field.type === 'url') return <UrlField field={field} value={value} onChange={onChange} />
  const numeric = field.type === 'number' || field.type === 'http-port'

  return (
    <input
      className="config-input"
      type={numeric ? 'number' : 'text'}
      placeholder={field.placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}
