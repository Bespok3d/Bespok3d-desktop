// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PluginConfigField } from '../../../data/types'
import type { ScopeChoice } from '../../../data/plugin-vars'

// What every part of the per-field scope control is told: the field, the choice standing now, how a
// pick is reported, which choice cannot be made right now and the caller's note on why.
export type ScopeProps = {
  field: PluginConfigField
  scope: ScopeChoice
  onScopeChange: (fieldKey: string, choice: ScopeChoice) => void
  disabledChoice?: ScopeChoice
  note?: string
}
