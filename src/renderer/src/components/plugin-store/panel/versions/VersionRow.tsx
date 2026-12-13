// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { KeyboardEvent, MouseEvent } from 'react'
import type { PluginSource } from '../../../../data/types'
import { useI18n } from '../../../../i18n/context'
import cx from '../../../../utils/cx'
import { versionLabel } from '../../../../utils/version'
import { IconTrash } from '../../../../design-system/icons'
import { ChannelMark } from '../../../common/badges/ChannelMark'
import { LocalBadge } from '../../../common/badges/LocalBadge'
import { StatusPill } from '../../../common/badges/StatusPill'
import { TrustPill } from '../../../common/badges/TrustPill'
import { useAssetInfo } from '../tabs/sources'
import { displayVersion } from './rows'

const SELECT_KEYS = [' ', 'Enter']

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
    <div className="source-sub ink-3">
      {source.local ? <LocalBadge /> : <span>{source.label}</span>}
      {stat.publishedAt && <span>{stat.publishedAt}</span>}
      {stat.downloadCount != null && <span>{t('store.downloads', { count: stat.downloadCount })}</span>}
      <TrustPill trust={source.trust} />
    </div>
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
  function selectFromKeyboard(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget || !SELECT_KEYS.includes(event.key)) return
    event.preventDefault()
    onSelect()
  }

  return (
    <div className={cx('source-row', selected && 'selected')} role="radio" aria-checked={selected} tabIndex={focusable ? 0 : -1} onClick={onSelect} onKeyDown={selectFromKeyboard}>
      <span className="radio-dot" aria-hidden="true" />
      <ChannelMark channel={source.channel} />
      <div className="source-main">
        <div className="source-line">
          <span className="mono source-version">{versionLabel(t, displayVersion(source.version), source.swVersion)}</span>
          {isInstalled && <StatusPill status="installed" />}
          {isPick && <span className="pick-tag">{t('panel.versions.pick_tag')}</span>}
        </div>
        <VersionRowSub source={source} />
      </div>
      {onRemoveLocal && (
        <button type="button" className="icon-btn" title={t('panel.versions.remove_local')} aria-label={t('panel.versions.remove_local')} onClick={removeLocal}>
          <IconTrash size={15} />
        </button>
      )}
    </div>
  )
}
