// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReleaseChannel } from '../../../../data/types'
import { useI18n } from '../../../../i18n/context'
import { allowsChannel } from '../../../../data/channels'
import { ChannelMark } from '../../../common/badges/ChannelMark'
import cx from '../../../../utils/cx'
import { FilterChip } from '../../../common/FilterChip'
import type { ChannelFilter } from './rows'

interface ChannelChipProps {
  channel: ReleaseChannel
  ceiling: ReleaseChannel
  active: boolean
  onSelect: (channel: ChannelFilter) => void
}

// A chip above the channel this plugin follows says so. The mark sits beside the channel name, so
// screen readers skip it rather than read the name twice.
function ChannelChip({ channel, ceiling, active, onSelect }: ChannelChipProps) {
  const { t } = useI18n()
  const above = !allowsChannel(ceiling, channel)

  return (
    <button type="button" className={cx('filter-chip', active && 'active', above && 'above')} aria-pressed={active} title={above ? t('panel.versions.above_hint') : undefined} onClick={() => onSelect(channel)}>
      <ChannelMark channel={channel} size="sm" />
      {t(`chan.${channel}`)}
      {above && <span className="chip-above">{t('panel.versions.above')}</span>}
    </button>
  )
}

// Filters the version rows by channel.
export function ChannelChips({ offered, ceiling, active, onSelect }: {
  offered: ReleaseChannel[]; ceiling: ReleaseChannel; active: ChannelFilter; onSelect: (channel: ChannelFilter) => void
}) {
  const { t } = useI18n()

  return (
    <div className="filter-chips" role="group" aria-label={t('panel.versions.filter')}>
      <FilterChip active={active === 'all'} onClick={() => onSelect('all')}>
        {t('panel.versions.all')}
      </FilterChip>
      {offered.map((channel) => (
        <ChannelChip key={channel} channel={channel} ceiling={ceiling} active={active === channel} onSelect={onSelect} />
      ))}
    </div>
  )
}
