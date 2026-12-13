// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import type { PluginConfigField } from '../../../data/types'
import type { ScopeChoice } from '../../../data/plugin-vars'
import { ScopeControl } from './scope-control'
import '../plugin-store.css'

export default { title: 'Store / Config / ScopeControl' }

const field: PluginConfigField = { key: 'SERVER', label: 'Server', type: 'text', scope: 'global' }

function Control({ initial, disabledChoice, note }: { initial: ScopeChoice; disabledChoice?: ScopeChoice; note?: string }) {
  const [scope, setScope] = useState(initial)

  return <ScopeControl field={field} scope={scope} disabledChoice={disabledChoice} note={note} onScopeChange={(_key, choice) => setScope(choice)} />
}

export function AllPrinters() {
  return <Control initial="global" />
}

export function ThisPrinterWithFlipNote() {
  return <Control initial="printer" />
}

export function ThisPrinterUnavailable() {
  return <Control initial="global" disabledChoice="printer" note="Select a printer to choose per printer." />
}
