// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { RequiredSettingsModal } from './RequiredSettingsModal'
import '../../plugin-store.css'

export default { title: 'Store / Plugin detail / Required settings' }

function noop() {}

const serverField = { key: 'SERVER', label: 'Spoolman server', type: 'text' as const, scope: 'printer' as const, required: true }
const apiKeyField = { key: 'API_KEY', label: 'API key', type: 'text' as const, scope: 'printer' as const, required: true }

export function Empty() {
  return <RequiredSettingsModal pluginTitle="Spoolman" category="filament" fields={[serverField, apiKeyField]} onSubmit={noop} onCancel={noop} />
}

export function PartlySaved() {
  return <RequiredSettingsModal pluginTitle="Spoolman" category="filament" fields={[serverField, apiKeyField]} saved={{ SERVER: 'http://spool.local' }} onSubmit={noop} onCancel={noop} />
}
