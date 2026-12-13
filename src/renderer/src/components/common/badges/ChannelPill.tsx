// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReleaseChannel } from '../../../data/types'
import { useI18n } from '../../../i18n/context'
import cx from '../../../utils/cx'
import { CHANNEL_LETTER } from './ChannelMark'

interface ChannelPillProps {
  channel: ReleaseChannel
  // Marks the channel the printer's copy came from (provenance) with the installed-chan accent.
  installed?: boolean
  title?: string
  compact?: boolean
}

export function ChannelPill({ channel, installed, title, compact = true }: ChannelPillProps) {
  const { t } = useI18n()

  return (
    <span className={cx('chan-pill', compact && 'compact', installed && 'installed-chan')} data-tone={channel} title={title}>
      <span className="chan-pill-letter" aria-hidden="true">{CHANNEL_LETTER[channel]}</span>
      <span className="chan-pill-name">{t(`chan.${channel}`)}</span>
    </span>
  )
}
