// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect, Fragment } from 'react'
import { useI18n } from '../../i18n/context'
import { interpolate } from '../../i18n'
import { IconBell, IconCheck, IconClose } from '../../design-system/icons'
import { useCatalog } from '../../data/catalog'
import { buildNotices, LIVE_CONDITION_NOTICE_IDS } from './notices'
import type { Notice, NoticeAction } from './notices'
import { visibleNotices, unreadCount, relativeTime } from './notice-state'
import { useNoticeState } from './useNoticeState'
import type { Section } from '../settings'
import type { PluginPageView } from '../plugin-store/detail/StoreDetailPanel'
import { useChannelPrefs } from '../common/hooks/useChannelPrefs'
import cx from '../../utils/cx'
import { Button } from '../common/Button'
import { useRebootNotices } from '../../data/active-watch'
import { rebootNoticeItems } from './reboot-notices'
import { useAdapterNotices } from './useAdapterNotices'
import { useLinkRefusalNotices } from './useLinkRefusalNotices'
import { isLinkRefusalNoticeId } from './link-refusal-notices'
import { useUnreadableSecretNotices } from './useUnreadableSecretNotices'
import { useNotificationPrefs } from './notification-prefs'
import { useCatalogNotices } from './useCatalogNotices'
import { NewPluginNotice } from './NewPluginNotice'
import { autoUpdateNotices } from './auto-update-notices'
import type { AutoUpdateOutcome } from '../auto-update/outcome'

interface NoticeItemProps {
  notice: Notice
  isRead: boolean
  seenAt: number
  now: number
  onAct: (notice: Notice) => void
  onMarkRead: () => void
  onDismiss: () => void
}

// The template is split at the bold param, so the param shows in bold wherever each language puts it.
function NoticeBody({ notice }: { notice: Notice }) {
  const { t } = useI18n()
  const boldParam = notice.boldParam
  if (!boldParam) return <>{t(notice.bodyKey, notice.params)}</>

  const boldValue = String(notice.params?.[boldParam] ?? '')
  const pieces = t(notice.bodyKey).split(`{${boldParam}}`)

  return (
    <>
      {pieces.map((piece, position) => (
        <Fragment key={position}>
          {position > 0 && <strong>{boldValue}</strong>}
          {interpolate(piece, notice.params)}
        </Fragment>
      ))}
    </>
  )
}

function NoticeItem({ notice, isRead, seenAt, now, onAct, onMarkRead, onDismiss }: NoticeItemProps) {
  const { t } = useI18n()
  const action = notice.action

  return (
    <div className={cx('notif-item', notice.severity, isRead && 'read')}>
      <span className={cx('notif-dot', isRead && 'read')} aria-hidden="true" />
      <div className="notif-item-text">
        <div className="notif-item-title">{t(notice.titleKey, notice.params)}</div>
        <div className="notif-item-body"><NoticeBody notice={notice} /></div>
        <div className="notif-item-time">{relativeTime(seenAt, now)}</div>
        {action && (
          <Button variant="primary" size="sm" onClick={() => onAct(notice)}>{t(action.labelKey, notice.params)}</Button>
        )}
      </div>
      <div className="notif-item-controls">
        {!isRead && (
          <Button variant="ghost" size="sm" icon title={t('notif.mark_read')} aria-label={t('notif.mark_read')} onClick={onMarkRead}>
            <IconCheck size={13} />
          </Button>
        )}
        {!notice.persistent && (
          <Button variant="ghost" size="sm" icon title={t('notif.dismiss')} aria-label={t('notif.dismiss')} onClick={onDismiss}>
            <IconClose size={13} />
          </Button>
        )}
      </div>
    </div>
  )
}

function NoticeEntry(props: NoticeItemProps) {
  const card = props.notice.newPlugin
  if (!card) return <NoticeItem {...props} />

  return <NewPluginNotice title={card.title} tagline={card.tagline} category={card.category} channel={card.channel} onOpen={() => props.onAct(props.notice)} onDismiss={props.onDismiss} />
}

export interface NotificationCenterProps {
  onOpenSettings: (pane: Section) => void
  onOpenPlugin: (pluginId: string, view?: PluginPageView) => void
  installedVersions: Record<string, string>
  installedSources: Record<string, string>
  installedFingerprints?: Record<string, string>
  autoUpdateOutcomes?: AutoUpdateOutcome[]
}

function startsFreshEachSession(noticeId: string): boolean {
  return LIVE_CONDITION_NOTICE_IDS.includes(noticeId) || isLinkRefusalNoticeId(noticeId)
}

export function NotificationCenter({ onOpenSettings, onOpenPlugin, installedVersions, installedSources, installedFingerprints, autoUpdateOutcomes = [] }: NotificationCenterProps) {
  const { t } = useI18n()
  const { plugins, sources, loading: catalogLoading } = useCatalog()
  const { ceilingFor, disabledChannels } = useChannelPrefs()
  const { state, markRead, dismiss, markAllRead, dismissAll, markSeen, rearm } = useNoticeState()
  const [open, setOpen] = useState(false)
  const rebootNotices = useRebootNotices()
  const { adapterNotices, applyAdapterOffer } = useAdapterNotices()
  const linkRefusalNotices = useLinkRefusalNotices()
  const unreadableSecretNotices = useUnreadableSecretNotices()
  const prefs = useNotificationPrefs()
  const catalogNotices = useCatalogNotices({ plugins, catalogReady: !catalogLoading, installedVersions, ceilingFor, disabledChannels, prefs })

  const notices = [...buildNotices({ sources, plugins, installedVersions, installedSources, installedFingerprints, ceilingFor, disabledChannels, showUpdates: prefs.updateAvailable }), ...catalogNotices, ...autoUpdateNotices(autoUpdateOutcomes, plugins, prefs), ...rebootNoticeItems(rebootNotices), ...adapterNotices, ...unreadableSecretNotices, ...linkRefusalNotices]
  const visible = visibleNotices(notices, state.dismissed)
  const unread = unreadCount(notices, state)
  const visibleIds = visible.map((notice) => notice.id)
  const dismissableIds = visible.filter((notice) => !notice.persistent).map((notice) => notice.id)
  const now = Date.now()

  // Re-arm live-condition notices once per session, so a state still broken since a previous session
  // (e.g. sources still need GitHub sign-in) shows again rather than staying silently read.
  useEffect(() => { rearm(startsFreshEachSession) }, [])
  // Stamp the first-seen time for the currently-shown notices (drives the relative-time label).
  useEffect(() => { markSeen(visibleIds) }, [visibleIds.join('|')])

  function runAction(action: NoticeAction): void {
    setOpen(false)
    if (action.kind === 'open-settings') onOpenSettings(action.pane)
    else if (action.kind === 'apply-adapter-offer') applyAdapterOffer(action.adapterId)
    else onOpenPlugin(action.pluginId, action.view)
  }

  function act(notice: Notice): void {
    markRead(notice.id)
    if (notice.action) runAction(notice.action)
  }

  return (
    <div className="notif">
      <Button
        variant="ghost"
        icon
        className="notif-bell"
        aria-label={t('notif.bell')}
        title={t('notif.bell')}
        onClick={() => setOpen((prev) => !prev)}
      >
        <IconBell size={16} />
        {unread > 0 && <span className="notif-badge" aria-hidden="true">{unread}</span>}
      </Button>
      {open && (
        <>
          <button className="notif-scrim" aria-hidden="true" tabIndex={-1} onClick={() => setOpen(false)} />
          <div className="notif-panel" role="dialog" aria-label={t('notif.title')}>
            <div className="notif-head">
              <span>{t('notif.title')}</span>
              {visible.length > 0 && (
                <span className="notif-head-actions">
                  <Button variant="ghost" size="sm" onClick={() => markAllRead(visibleIds)}>{t('notif.mark_all_read')}</Button>
                  <Button variant="ghost" size="sm" onClick={() => dismissAll(dismissableIds)}>{t('notif.dismiss_all')}</Button>
                </span>
              )}
            </div>
            {visible.length === 0 ? (
              <div className="notif-empty">{t('notif.empty')}</div>
            ) : (
              visible.map((notice) => (
                <NoticeEntry
                  key={notice.id}
                  notice={notice}
                  isRead={state.read.includes(notice.id)}
                  seenAt={notice.happenedAt ?? state.seen[notice.id] ?? now}
                  now={now}
                  onAct={act}
                  onMarkRead={() => markRead(notice.id)}
                  onDismiss={() => dismiss(notice.id)}
                />
              ))
            )}
          </div>
        </>
      )}
    </div>
  )
}
