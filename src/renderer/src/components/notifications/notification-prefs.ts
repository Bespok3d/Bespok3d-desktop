// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react'
import type { NotificationPrefs } from '../../../../main/settings'
import { useAsyncResource } from '../common/hooks/useAsyncResource'

export const ALL_NOTIFICATIONS_ON: NotificationPrefs = { channelUpdates: true, newPlugins: true, updateAvailable: true, autoUpdateDone: true }
export const ALL_NOTIFICATIONS_OFF: NotificationPrefs = { channelUpdates: false, newPlugins: false, updateAvailable: false, autoUpdateDone: false }

const PREFS_CHANGED_EVENT = 'b3d:notification-prefs-changed'

// Settings has no change event, so the pane that saves the choices tells the center in the same window.
export function announceNotificationPrefs(prefs: NotificationPrefs): void {
  window.dispatchEvent(new CustomEvent<NotificationPrefs>(PREFS_CHANGED_EVENT, { detail: prefs }))
}

// The saved choices. Until they are read every kind counts as off, so a notice never flashes up for a
// user who switched it off.
export function useNotificationPrefs(): NotificationPrefs {
  const saved = useAsyncResource(() => window.b3d.settings.get(), [])
  const [announced, setAnnounced] = useState<NotificationPrefs | null>(null)
  function listenForChanges() {
    function remember(event: Event) { setAnnounced((event as CustomEvent<NotificationPrefs>).detail) }
    window.addEventListener(PREFS_CHANGED_EVENT, remember)

    return () => window.removeEventListener(PREFS_CHANGED_EVENT, remember)
  }
  useEffect(listenForChanges, [])
  if (announced) return announced
  if (saved.value === null) return ALL_NOTIFICATIONS_OFF

  return saved.value.notifications ?? ALL_NOTIFICATIONS_ON
}
