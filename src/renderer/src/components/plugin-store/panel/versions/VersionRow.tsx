// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { MouseEvent } from 'react'
import type { PluginSource } from '../../../../data/types'
import { useI18n } from '../../../../i18n/context'
import cx from '../../../../utils/cx'
import { versionLabel } from '../../../../utils/version'
import { IconTrash } from '../../../../design-system/icons'
import { Button } from '../../../common/Button'
import { ChannelMark } from '../../../common/badges/ChannelMark'
import { LocalBadge } from '../../../common/badges/LocalBadge'
import { StatusPill } from '../../../common/badges/StatusPill'
import { TrustPill } from '../../../common/badges/TrustPill'
import { useAssetInfo } from '../tabs/sources'
import { displayVersion } from './rows'

interface VersionRowProps {
  source: PluginSource
  selected: boolean
  focusable: boolean
  isInstalled: boolean
  isPick: boolean
  onSelect: () => void
  // Given only for a file the user put on this machine: the only kind they can remove from the app.
  onRemoveLocal?: () => void
}

// Where the row comes from, its date and its downloads. The date and downloads show only when the
// release host reports them.
function VersionRowSub({ source }: { source: PluginSource }) {
  const { t } = useI18n()
  const stat = useAssetInfo(source.downloadUrl)

  return (
    <span className="source-sub">
      {source.local ? <LocalBadge /> : <span className="source-label">{source.label}</span>}
      {stat.publishedAt && <span>{stat.publishedAt}</span>}
      {stat.downloadCount != null && <span>{t('store.downloads', { count: stat.downloadCount })}</span>}
      <TrustPill trust={source.trust} />
    </span>
  )
}

// One version the plugin offers. The row shows what that list OFFERS, never the installed version:
// a list that moved ahead of the printer must advertise its new build.
export function VersionRow({ source, selected, focusable, isInstalled, isPick, onSelect, onRemoveLocal }: VersionRowProps) {
  const { t } = useI18n()
  function removeLocal(event: MouseEvent) {
    event.stopPropagation()
    onRemoveLocal?.()
  }

  return (
    <div className="source-row-wrap">
      <button type="button" role="radio" aria-checked={selected} tabIndex={focusable ? 0 : -1} className={cx('source-row', selected && 'selected')} onClick={onSelect}>
        <span className={cx('source-radio', selected && 'on')} aria-hidden="true" />
        <ChannelMark channel={source.channel} />
        <span className="source-main">
          <span className="source-line">
            <span className="source-version">{versionLabel(t, displayVersion(source.version), source.swVersion)}</span>
            {isInstalled && <StatusPill status="installed" />}
            {isPick && <span className="pick-tag">{t('panel.versions.pick_tag')}</span>}
          </span>
          <VersionRowSub source={source} />
        </span>
      </button>
      {onRemoveLocal && (
        <Button variant="ghost" icon className="source-remove" type="button" title={t('panel.versions.remove_local')} aria-label={t('panel.versions.remove_local')} onClick={removeLocal}>
          <IconTrash size={14} />
        </Button>
      )}
    </div>
  )
}
