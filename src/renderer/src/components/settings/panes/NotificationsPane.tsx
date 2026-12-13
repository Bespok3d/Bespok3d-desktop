// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import type { NotificationPrefs } from '../../../../../main/settings'
import { Group } from '../../common/Group'
import { SettingRow } from '../../common/SettingRow'
import { Toggle } from '../../common/Toggle'
import { useAsyncResource } from '../../common/hooks/useAsyncResource'
import { useI18n } from '../../../i18n/context'

type NotificationKind = keyof NotificationPrefs

const NOTIFICATION_KINDS: NotificationKind[] = ['channelUpdates', 'newPlugins', 'updateAvailable', 'autoUpdateDone']
const ALL_ON: NotificationPrefs = { channelUpdates: true, newPlugins: true, updateAvailable: true, autoUpdateDone: true }

export function NotificationsPane() {
  const { t } = useI18n()
  const settings = useAsyncResource(() => window.b3d.settings.get(), [])
  const [changed, setChanged] = useState<NotificationPrefs | null>(null)
  const prefs = changed ?? settings.value?.notifications ?? ALL_ON
  // Until the saved choices are read, a switch would write the defaults over them.
  const unread = settings.value === null

  function change(kind: NotificationKind, on: boolean) {
    const next = { ...prefs, [kind]: on }
    setChanged(next)
    void window.b3d.settings.set({ notifications: next })
  }

  return (
    <>
      <div className="set-pane-intro">{t('set.notifications.hint')}</div>
      <Group>
        {NOTIFICATION_KINDS.map((kind) => (
          <SettingRow
            key={kind}
            label={t(`set.notifications.${kind}`)}
            hint={t(`set.notifications.${kind}.hint`)}
            controls={<Toggle on={prefs[kind]} disabled={unread} ariaLabel={t(`set.notifications.${kind}`)} onChange={(on) => change(kind, on)} />}
          />
        ))}
      </Group>
    </>
  )
}
