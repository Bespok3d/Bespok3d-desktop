// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReleaseChannel } from '../../../../data/types'
import { useI18n } from '../../../../i18n/context'
import { Button } from '../../../common/Button'
import { Segmented } from '../../../common/Segmented'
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

// The mark sits beside the channel name, so it is hidden from screen readers to avoid reading the name twice.
// A switched-off channel shows only because the plugin still follows it, so it cannot be picked again.
function followOption(channel: ReleaseChannel, channelName: string, switchedOff: boolean) {
  return { value: channel, label: channelName, disabled: switchedOff, icon: <span aria-hidden="true"><ChannelMark channel={channel} size="sm" /></span> }
}

// Which channel this plugin follows, a picker to change it for this plugin only, and the way back to the
// user's default.
export function ChannelFollow({ ceiling, disabledChannels, overridden, onFollow, onReset }: ChannelFollowProps) {
  const { t } = useI18n()
  const options = followChoices(disabledChannels, ceiling).map((channel) => followOption(channel, t(`chan.${channel}`), disabledChannels.includes(channel)))

  return (
    <div className="channel-follow">
      <div className="channel-follow-text">
        <span className="channel-follow-label">{t('panel.follow.label', { channel: t(`chan.${ceiling}`) })}</span>
        <span className="channel-follow-hint">{t(overridden ? 'panel.follow.override_hint' : 'panel.follow.default_hint')}</span>
      </div>
      {onFollow && (
        <div role="group" aria-label={t('panel.follow.picker')}>
          <Segmented value={ceiling} options={options} onChange={onFollow} />
        </div>
      )}
      {overridden && onReset && <Button variant="ghost" size="sm" onClick={onReset}>{t('panel.follow.reset')}</Button>}
    </div>
  )
}
