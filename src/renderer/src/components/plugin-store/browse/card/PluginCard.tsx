// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { KeyboardEvent } from 'react'
import { useI18n } from '../../../../i18n/context'
import cx from '../../../../utils/cx'
import { CardHead } from './CardHead'
import { CardFoot } from './CardFoot'
import { cardMode } from './cardMode'
import { cardStatus } from './cardStatus'
import type { CardOps, CardState } from './types'

export interface PluginCardProps extends CardState {
  layout: 'grid' | 'list'
  showCategory?: boolean
  // Select mode (multi-install): a click toggles the pick instead of opening the panel. selectable is
  // false for cards that cannot be batch-installed (already on the printer).
  selecting?: boolean
  selectable?: boolean
  selected?: boolean
  onToggleSelect?: () => void
  onOpen: () => void
  onInstall?: () => void
  onUpdate?: () => void
  onShowError?: () => void
  ops?: CardOps
  uploadPercent?: number
  awaitingSettings?: boolean
  justInstalled?: boolean
  queued?: boolean
  autoUpdate?: boolean
  // Titles of the dependencies that install together with this plugin.
  depTitles?: string[]
}

function CardBody({ tagline, requires }: { tagline: string; requires: string[] }) {
  const { t } = useI18n()

  return (
    <div className="card-body">
      <p className="card-tagline">{tagline}</p>
      {requires.length > 0 && <p className="card-requires">{t('store.card.requires', { names: requires.join(', ') })}</p>}
    </div>
  )
}

export function PluginCard(props: PluginCardProps) {
  const { plugin, installed, hasUpdate, deactivated, layout, selecting = false, selectable = false, selected = false, onToggleSelect, onOpen } = props
  const inert = selecting && !selectable
  function activate() {
    if (inert) return
    if (selecting) onToggleSelect?.()
    else onOpen()
  }
  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    activate()
  }

  return (
    <div
      data-flip-key={plugin.id} data-layout={layout} data-mode={cardMode({ phase: props.ops?.phase ?? 'idle', awaitingSettings: props.awaitingSettings, justInstalled: props.justInstalled })} role="button" tabIndex={0} aria-pressed={selecting ? selected : undefined} aria-disabled={inert || undefined}
      className={cx('card', installed && 'installed', hasUpdate && 'has-update', layout === 'list' && 'list', selecting && 'selecting', selected && 'selected', inert && 'inert')}
      onClick={activate} onKeyDown={handleKey}
    >
      <CardHead {...props} selecting={selecting} selectable={selectable} selected={selected} status={cardStatus({ installed, hasUpdate, deactivated, queued: props.queued })} autoUpdate={props.autoUpdate ?? false} />
      <CardBody tagline={plugin.tagline} requires={props.depTitles ?? plugin.deps} />
      <CardFoot {...props} selecting={selecting} />
    </div>
  )
}
