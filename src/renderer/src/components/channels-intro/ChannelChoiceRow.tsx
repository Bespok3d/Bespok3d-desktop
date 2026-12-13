// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useId } from 'react'
import type { ReleaseChannel } from '../../data/types'
import { ChannelMark } from '../common/badges/ChannelMark'
import { Toggle } from '../common/Toggle'
import { useI18n } from '../../i18n/context'
import cx from '../../utils/cx'

interface ChannelChoiceRowProps {
  channel: ReleaseChannel
  enabled: boolean
  isDefault: boolean
  onToggle: (on: boolean) => void
  onMakeDefault: () => void
}

export function ChannelChoiceRow({ channel, enabled, isDefault, onToggle, onMakeDefault }: ChannelChoiceRowProps) {
  const { t } = useI18n()
  const channelName = t(`chan.${channel}`)
  const nameId = useId()
  const choiceId = useId()

  return (
    <li className={cx('chan-card', enabled ? 'enabled' : 'disabled', isDefault && 'primary')}>
      <ChannelMark channel={channel} size="lg" />
      <div className="chan-body">
        <div className="chan-head">
          <span className="chan-name" id={nameId}>{channelName}</span>
          <span className="ink-3 small">{t(`chan.${channel}.cadence`)}</span>
        </div>
        <span className="ink-3 small">{t(`chan.${channel}.desc`)}</span>
        {/* Named with the channel, so the five choices do not all read the same "Make default". */}
        <button type="button" role="radio" aria-checked={isDefault} aria-labelledby={`${nameId} ${choiceId}`} disabled={!enabled} className={cx('default-choice', isDefault && 'active')} onClick={onMakeDefault}>
          <span className="radio-dot" aria-hidden="true" />
          <span id={choiceId}>{isDefault ? t('chan.firstrun.is_default') : t('chan.firstrun.make_default')}</span>
        </button>
      </div>
      <Toggle on={enabled} onChange={onToggle} ariaLabel={t('chan.firstrun.toggle', { channel: channelName })} />
    </li>
  )
}
