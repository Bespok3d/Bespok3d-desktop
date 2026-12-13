// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import type { NotificationPrefs } from '../../../../../main/settings'
import { SettingRow } from '../../common/SettingRow'
import { Toggle } from '../../common/Toggle'
import { useAsyncResource } from '../../common/hooks/useAsyncResource'
import { ALL_NOTIFICATIONS_ON, announceNotificationPrefs } from '../../notifications/notification-prefs'
import { useI18n } from '../../../i18n/context'

type NotificationKind = keyof NotificationPrefs

const NOTIFICATION_KINDS: NotificationKind[] = ['channelUpdates', 'newPlugins', 'updateAvailable', 'autoUpdateDone']

export function NotificationsPane() {
  const { t } = useI18n()
  const settings = useAsyncResource(() => window.b3d.settings.get(), [])
  const [changed, setChanged] = useState<NotificationPrefs | null>(null)
  const prefs = changed ?? settings.value?.notifications ?? ALL_NOTIFICATIONS_ON
  // Until the saved choices are read, a switch would write the defaults over them.
  const unread = settings.value === null

  function change(kind: NotificationKind, on: boolean) {
    const next = { ...prefs, [kind]: on }
    setChanged(next)
    void window.b3d.settings.set({ notifications: next })
    announceNotificationPrefs(next)
  }

  return (
    <section className="settings-pane">
      <header className="settings-pane-head">
        <h3 className="settings-pane-title">{t('settings.notifications.title')}</h3>
        <p className="ink-3">{t('settings.notifications.hint')}</p>
      </header>
      <div className="settings-group">
        {NOTIFICATION_KINDS.map((kind) => (
          <SettingRow
            key={kind}
            label={t(`settings.notifications.${kind}`)}
            hint={t(`settings.notifications.${kind}.hint`)}
            controls={<Toggle on={prefs[kind]} disabled={unread} ariaLabel={t(`settings.notifications.${kind}`)} onChange={(on) => change(kind, on)} />}
          />
        ))}
      </div>
    </section>
  )
}
