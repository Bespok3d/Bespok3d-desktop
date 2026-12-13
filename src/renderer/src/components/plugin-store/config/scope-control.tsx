// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { ScopeNotes } from './scope-notes'
import type { ScopeProps } from './scope-props'
import { ScopeSwitch } from './scope-switch'

// The per-field scope choice: shared across the fleet, or this printer's own value. Always visible
// wherever scope applies (a control that appears and disappears reads as a bug); a choice that
// cannot be made right now is DISABLED via disabledChoice and explained by the caller (a section
// note or the `note` prop). The flip microcopy appears when the choice differs from the manifest
// hint, saying what the next save will do with the value. Shared by the detail panel's config
// rows, the batch capture, and the Settings defaults pane.
export function ScopeControl(props: ScopeProps) {
  return (
    <div className="cfg-label-row">
      <ScopeSwitch {...props} />
      <ScopeNotes field={props.field} scope={props.scope} note={props.note} />
    </div>
  )
}
