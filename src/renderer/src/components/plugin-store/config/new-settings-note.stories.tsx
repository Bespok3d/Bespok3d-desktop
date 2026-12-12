// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { NewSettingsNote } from './new-settings-note'
import '../plugin-store.css'

export default { title: 'Store / Config / NewSettingsNote' }

// An update brought two new options, both fine as they come.
export function TwoNewOptions() {
  return (
    <NewSettingsNote
      fields={[
        { key: 'SNAPSHOT_FPS', label: 'Snapshot rate', type: 'number', scope: 'global', default: '5' },
        { key: 'NIGHT_MODE', label: 'Night mode', type: 'toggle', scope: 'global', default: 'false' },
      ]}
    />
  )
}
