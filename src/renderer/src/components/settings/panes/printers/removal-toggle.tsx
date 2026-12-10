// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { Toggle } from '../../../common/Toggle'

// One opt-in in a removal dialog: a switch, what it does, and what that costs. The Remove dialog asks
// whether to tear Bespok3d down on the printer too, and removing Bespok3d asks whether settings and
// data go with it; both read the same way.
export function RemovalToggle({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (value: boolean) => void }) {
  return (
    <div className="printer-remove-teardown">
      <Toggle on={on} onChange={onChange} ariaLabel={label} />
      <span>
        <span className="printer-remove-teardown-label">{label}</span>
        <span className="printer-remove-teardown-hint">{hint}</span>
      </span>
    </div>
  )
}
