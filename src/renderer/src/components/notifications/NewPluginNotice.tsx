// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useI18n } from '../../i18n/context'
import { IconArrow, IconClose } from '../../design-system/icons'
import { PluginCategoryIcon } from '../plugin-store/PluginCategoryIcon'
import { ChannelMark } from '../common/badges/ChannelMark'
import type { ReleaseChannel } from '../../data/types'

export interface NewPluginNoticeProps {
  title: string
  tagline: string
  category: string
  channel: ReleaseChannel
  onOpen: () => void
  onDismiss: () => void
}

export function NewPluginNotice({ title, tagline, category, channel, onOpen, onDismiss }: NewPluginNoticeProps) {
  const { t } = useI18n()

  return (
    <article className="notice" data-severity="info">
      <PluginCategoryIcon category={category} size={18} />
      <div className="notice-main">
        <span className="eyebrow">{t('notice.new_plugin.eyebrow')}</span>
        <div className="notice-title-row">
          <h4 className="notice-title">{title}</h4>
          <ChannelMark channel={channel} size="sm" />
        </div>
        <p className="notice-body">{tagline}</p>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onOpen}>
          {t('btn.open')}
          <IconArrow size={13} />
        </button>
      </div>
      <button type="button" className="icon-btn" aria-label={t('btn.dismiss')} onClick={onDismiss}>
        <IconClose size={14} />
      </button>
    </article>
  )
}
