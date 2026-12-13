// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { NotificationsPane } from './NotificationsPane'
import '../settings.css'

export default { title: 'Settings / Notifications' }

// The catalog keeps the settings in memory with "Auto-update done" switched off, so both states show.
export function Notifications() {
  return <div className="settings-body"><NotificationsPane /></div>
}
