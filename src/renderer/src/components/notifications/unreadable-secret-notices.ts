// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A saved sign-in that is there but cannot be read, as a notice. It stays until the user signs in
// again, because until then every private list and every upload fails for the same reason.
import { UNREADABLE_SECRET_NOTICE_ID } from './notices'
import type { Notice } from './notices'

export function unreadableSecretNoticeItems(unreadableKeys: string[]): Notice[] {
  if (unreadableKeys.length === 0) return []

  return [{
    id: UNREADABLE_SECRET_NOTICE_ID,
    severity: 'error',
    titleKey: 'notif.secret_unreadable.title',
    bodyKey: 'notif.secret_unreadable.body',
    action: { kind: 'open-settings', pane: 'git-host', labelKey: 'notif.secret_unreadable.action' },
    persistent: true,
  }]
}
