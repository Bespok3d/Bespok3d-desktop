// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReleaseChannel } from '../../../data/types'
import { useI18n } from '../../../i18n/context'

// One letter per channel, so the mark still tells channels apart for a reader who cannot tell the
// tones apart. The letters are the channel names' initials in every language the store ships.
export const CHANNEL_LETTER: Record<ReleaseChannel, string> = {
  lts: 'L',
  stable: 'S',
  rc: 'R',
  testing: 'T',
  experiment: 'E',
}

interface ChannelMarkProps {
  channel: ReleaseChannel
  size?: 'sm' | 'md' | 'lg'
}

export function ChannelMark({ channel, size = 'md' }: ChannelMarkProps) {
  const { t } = useI18n()
  const channelName = t(`chan.${channel}`)

  return (
    <span className="chan-mark" data-tone={channel} data-size={size} title={channelName} role="img" aria-label={channelName}>
      {CHANNEL_LETTER[channel]}
    </span>
  )
}
