// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PluginConfigField } from '../../../data/types'
import { masksValue, toggleOffValue, toggleOnValue } from '../../../data/plugin-config'
import { Toggle } from '../../common/Toggle'
import { AddressField } from './address-field'
import { HOSTNAME_TYPE } from '../../../../../main/store/hostname-label'
import { HostnameField } from './hostname-field'
import { UrlField } from './url-field'

function SecretInput({ field, value, onChange }: {
  field: PluginConfigField; value: string; onChange: (next: string) => void
}) {
  return (
    <input
      className="input"
      type="password"
      autoComplete="off"
      placeholder={field.placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}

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
      <select className="input" value={value} onChange={(event) => onChange(event.target.value)}>
        {(field.options ?? []).map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    )
  }
  // A secret is masked whatever it holds: an address or a URL with a token in it is still a secret.
  if (masksValue(field)) return <SecretInput field={field} value={value} onChange={onChange} />
  if (field.type === 'address') return <AddressField field={field} value={value} formValues={formValues} onChange={onChange} />
  if (field.type === 'url') return <UrlField field={field} value={value} onChange={onChange} />
  if (field.type === HOSTNAME_TYPE) return <HostnameField field={field} value={value} onChange={onChange} />
  const numeric = field.type === 'number' || field.type === 'http-port'

  return (
    <input
      className={numeric ? 'input mono' : 'input'}
      type={numeric ? 'number' : 'text'}
      placeholder={field.placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}
