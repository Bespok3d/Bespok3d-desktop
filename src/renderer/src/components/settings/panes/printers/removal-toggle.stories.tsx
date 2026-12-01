// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import { RemovalToggle } from './removal-toggle'
import { makeT } from '../../../../i18n'
import './printers.css'

export default { title: 'Settings / Printers / Removal opt-ins' }

const t = makeT('en')

function Interactive({ labelKey, startOn }: { labelKey: string; startOn: boolean }) {
  const [on, setOn] = useState(startOn)

  return <RemovalToggle label={t(labelKey)} hint={t(`${labelKey}_hint`)} on={on} onChange={setOn} />
}

// The Remove dialog's opt-in: also tear Bespok3d down on the printer.
export function AlsoRemoveFromThePrinter() {
  return <Interactive labelKey="printers.remove_also_teardown" startOn={false} />
}

// Removing Bespok3d keeps settings and plugin data unless this is on.
export function AlsoRemoveSettingsAndData() {
  return <Interactive labelKey="printers.remove_data" startOn={false} />
}

export function AlsoRemoveSettingsAndDataOn() {
  return <Interactive labelKey="printers.remove_data" startOn />
}
