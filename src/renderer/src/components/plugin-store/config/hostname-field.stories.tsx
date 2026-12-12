// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import { HostnameField } from './hostname-field'
import type { PluginConfigField } from '../../../data/types'
import '../plugin-store.css'

export default { title: 'Store / Config / HostnameField' }

const TAILSCALE_HOSTNAME: PluginConfigField = {
  key: 'TS_HOSTNAME',
  label: 'Hostname',
  type: 'hostname',
  scope: 'printer',
  placeholder: 'bespok3d-printer',
}

// The field owns no value of its own, exactly as it does inside a real config form.
function Field({ start }: { start: string }) {
  const [value, setValue] = useState(start)

  return (
    <div className="config-field">
      <HostnameField field={TAILSCALE_HOSTNAME} value={value} onChange={setValue} />
    </div>
  )
}

// The default made from a printer called "unU1".
export function FromThePrinterName() {
  return <Field start="unu1-printer" />
}

// Typed with capitals and a space: leaving the field shows "workshop-u1".
export function TypedFreely() {
  return <Field start="Workshop U1" />
}
