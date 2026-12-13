// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Plugin, ReleaseChannel } from '../../../../data/types'
import { versionLabel } from '../../../../utils/version'
import { useI18n } from '../../../../i18n/context'
import { IconCheck, IconRefresh } from '../../../../design-system/icons'
import { ChannelPill } from '../../../common/badges/ChannelPill'
import { LocalBadge } from '../../../common/badges/LocalBadge'
import { StatusPill, type StatusKind } from '../../../common/badges/StatusPill'
import { TrustPill } from '../../../common/badges/TrustPill'
import { PluginCategoryIcon } from '../../PluginCategoryIcon'
import type { CardState } from './types'

interface CardHeadProps extends CardState {
  showCategory?: boolean
  selecting: boolean
  selectable: boolean
  selected: boolean
  status: StatusKind | null
  autoUpdate: boolean
}

// One channel marker per card: when installed, the channel the printer is on; otherwise the would-install
// channel, but only when it is not plain stable (stable needs no pill).
function shownChannel(installed: boolean, installedChannel: ReleaseChannel | undefined, displayChannel: ReleaseChannel): ReleaseChannel | null {
  if (installed) return installedChannel ?? null

  return displayChannel === 'stable' ? null : displayChannel
}

function SourceMark({ plugin, displaySource }: { plugin: Plugin; displaySource?: string }) {
  if (plugin.local) return <LocalBadge />
  if (!displaySource) return null

  return <span className="source-badge" title={displaySource}>{displaySource}</span>
}

function CardMeta({ plugin, installed, installedVersion, displayVersion, displaySwVersion, displaySource, displayTrust, displayChannel, installedChannel, showCategory }: CardHeadProps) {
  const { t } = useI18n()
  const channel = shownChannel(installed, installedChannel, displayChannel)

  return (
    <div className="card-meta">
      {channel && <ChannelPill channel={channel} installed={installed} compact title={installed ? t('store.installed_channel') : undefined} />}
      <span className="mono card-version">{installed ? versionLabel(t, installedVersion ?? displayVersion) : versionLabel(t, displayVersion, displaySwVersion)}</span>
      <SourceMark plugin={plugin} displaySource={displaySource} />
      {plugin.sources.length > 1 && <span className="card-sources" title={t('store.multi_source_hint')}>{t('store.sources_count', { count: plugin.sources.length })}</span>}
      {showCategory && <span className="cat-chip">{t(`cat.${plugin.category}`)}</span>}
      <TrustPill trust={displayTrust ?? plugin.trust} icon title={displayTrust ?? plugin.trust} />
    </div>
  )
}

export function CardHead(props: CardHeadProps) {
  const { t } = useI18n()
  const { plugin, selecting, selectable, selected, status, autoUpdate } = props

  return (
    <div className="card-head">
      {selecting && selectable && <span className="card-check" data-checked={selected}>{selected && <IconCheck size={12} />}</span>}
      <PluginCategoryIcon category={plugin.category} size={24} />
      <div className="card-title-wrap">
        <h3 className="card-title">{plugin.title}</h3>
        <CardMeta {...props} />
      </div>
      <div className="card-status">
        {status && <StatusPill status={status} />}
        {autoUpdate && <span className="auto-mark" title={t('store.card.auto_on')} aria-label={t('store.card.auto_on')}><IconRefresh size={12} /></span>}
      </div>
    </div>
  )
}
