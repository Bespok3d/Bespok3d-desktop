// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReleaseChannel } from '../../../../data/types'
import { useI18n } from '../../../../i18n/context'
import cx from '../../../../utils/cx'
import { Button } from '../../../common/Button'
import { ChannelMark } from '../../../common/badges/ChannelMark'
import { followChoices } from './rows'

interface ChannelFollowProps {
  // The channel this plugin follows: the user's default, or the per-plugin choice when there is one.
  ceiling: ReleaseChannel
  disabledChannels: ReleaseChannel[]
  // True when this plugin has its own channel instead of the user's default.
  overridden: boolean
  onFollow?: (channel: ReleaseChannel) => void
  onReset?: () => void
}

// A switched-off channel shows only because the plugin still follows it, so it cannot be picked again.
function FollowButton({ channel, following, switchedOff, onFollow }: { channel: ReleaseChannel; following: boolean; switchedOff: boolean; onFollow?: (channel: ReleaseChannel) => void }) {
  const { t } = useI18n()

  return (
    <button type="button" role="radio" aria-checked={following} aria-label={t(`chan.${channel}`)} disabled={switchedOff} className={cx('seg-btn', following && 'active')} onClick={() => onFollow?.(channel)}>
      <ChannelMark channel={channel} size="sm" />
    </button>
  )
}

// Which channel this plugin follows, a picker to change it for this plugin only, and the way back to the
// user's default.
export function ChannelFollow({ ceiling, disabledChannels, overridden, onFollow, onReset }: ChannelFollowProps) {
  const { t } = useI18n()

  return (
    <div className="channel-follow">
      <div className="channel-follow-text">
        <span>{t('panel.follow.label', { channel: t(`chan.${ceiling}`) })}</span>
        <span className="ink-3 small">{t(overridden ? 'panel.follow.override_hint' : 'panel.follow.default_hint')}</span>
      </div>
      {onFollow && (
        <div className="seg" role="radiogroup" aria-label={t('panel.follow.picker')}>
          {followChoices(disabledChannels, ceiling).map((channel) => (
            <FollowButton key={channel} channel={channel} following={channel === ceiling} switchedOff={disabledChannels.includes(channel)} onFollow={onFollow} />
          ))}
        </div>
      )}
      {overridden && onReset && <Button variant="ghost" size="sm" className="btn-link" onClick={onReset}>{t('panel.follow.reset')}</Button>}
    </div>
  )
}
