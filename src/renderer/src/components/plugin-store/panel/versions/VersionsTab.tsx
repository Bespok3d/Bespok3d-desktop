// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import type { Plugin, PluginSource, ReleaseChannel } from '../../../../data/types'
import { useI18n } from '../../../../i18n/context'
import { Button } from '../../../common/Button'
import { effectiveVariant } from '../../../../data/channels'
import { sourceKey } from '../tabs/sources'
import { ChannelFollow } from './ChannelFollow'
import { ChannelChips } from './ChannelChips'
import { InstallPick } from './InstallPick'
import { isHiddenRow, offeredChannels, sortNewestFirst, type ChannelFilter, type InstalledState } from './rows'
import { VersionsSection } from './VersionsSection'

interface VersionsTabProps {
  plugin: Plugin
  selectedKey?: string
  installed: InstalledState
  // The channel this plugin follows, the user's default, and the channels the user switched off.
  ceiling: ReleaseChannel
  primaryChannel: ReleaseChannel
  disabledChannels: ReleaseChannel[]
  // The per-plugin channel, when the user set one.
  channelOverride?: ReleaseChannel
  onSelect: (key: string) => void
  onSelectVariant: (variant?: PluginSource) => void
  onChannelPref?: (channel: ReleaseChannel) => void
  onResetChannelPref?: () => void
  onRemoveLocal?: () => void
}

interface VersionRows {
  shown: PluginSource[]
  hiddenCount: number
  offered: ReleaseChannel[]
  activeFilter: ChannelFilter
  showAll: boolean
  setFilter: (filter: ChannelFilter) => void
  toggleShowAll: () => void
}

// Which rows show: newest first, switched-off channels hidden until the user asks for them, then the
// channel filter. A filter on a channel no visible row offers falls back to every row. The row the tab
// opened on stays listed, so moving the choice off it does not make it vanish.
function useVersionRows(plugin: Plugin, disabledChannels: ReleaseChannel[], selectedKey: string | undefined, installed: InstalledState): VersionRows {
  const [filter, setFilter] = useState<ChannelFilter>('all')
  const [showAll, setShowAll] = useState(false)
  const [openedKey] = useState(selectedKey)
  const sorted = sortNewestFirst(plugin.sources)
  const unhidden = sorted.filter((source) => !isHiddenRow(source, { disabledChannels, pickedKeys: [openedKey, selectedKey], installed }))
  const visible = showAll ? sorted : unhidden
  const offered = offeredChannels(visible)
  const activeFilter = filter !== 'all' && offered.includes(filter) ? filter : 'all'
  const shown = activeFilter === 'all' ? visible : visible.filter((source) => source.channel === activeFilter)

  // A filter left on a channel that the toggle hides would quietly come back with it, so it resets.
  function toggleShowAll() {
    setFilter('all')
    setShowAll(!showAll)
  }

  return { shown, hiddenCount: sorted.length - unhidden.length, offered, activeFilter, showAll, setFilter, toggleShowAll }
}

function ShowAllToggle({ rows }: { rows: VersionRows }) {
  const { t } = useI18n()
  if (rows.hiddenCount === 0) return null

  return (
    <Button variant="ghost" size="sm" className="btn-link" aria-pressed={rows.showAll} onClick={rows.toggleShowAll}>
      {rows.showAll ? t('panel.versions.hide_off') : t('panel.versions.show_all', { count: rows.hiddenCount })}
    </Button>
  )
}

// The detail window's Versions tab: what Install picks, the channel this plugin follows, and every
// version the plugin offers.
export function VersionsTab({ plugin, selectedKey, installed, ceiling, primaryChannel, disabledChannels, channelOverride, onSelect, onSelectVariant, onChannelPref, onResetChannelPref, onRemoveLocal }: VersionsTabProps) {
  const rows = useVersionRows(plugin, disabledChannels, selectedKey, installed)
  const pick = effectiveVariant(plugin, ceiling, disabledChannels)
  function follow(channel: ReleaseChannel) {
    if (channel === ceiling) return
    onChannelPref?.(channel)
    onSelectVariant(effectiveVariant(plugin, channel, disabledChannels))
  }
  function resetToDefault() {
    onResetChannelPref?.()
    onSelectVariant(effectiveVariant(plugin, primaryChannel, disabledChannels))
  }

  return (
    <div className="panel-section-stack">
      {pick && <InstallPick pick={pick} />}
      <ChannelFollow
        ceiling={ceiling} disabledChannels={disabledChannels} overridden={channelOverride !== undefined}
        onFollow={onChannelPref && follow} onReset={onResetChannelPref && resetToDefault}
      />
      <VersionsSection
        sources={rows.shown} allSources={plugin.sources} selectedKey={selectedKey} installed={installed}
        pickKey={pick && sourceKey(pick)} onSelect={onSelect} onRemoveLocal={onRemoveLocal} headAction={<ShowAllToggle rows={rows} />}
      >
        {rows.offered.length > 1 && <ChannelChips offered={rows.offered} ceiling={ceiling} active={rows.activeFilter} onSelect={rows.setFilter} />}
      </VersionsSection>
    </div>
  )
}
