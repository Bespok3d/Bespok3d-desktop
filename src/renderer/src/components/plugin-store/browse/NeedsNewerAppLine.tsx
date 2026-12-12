// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useI18n } from '../../../i18n/context'
import type { NeedsNewerApp } from '../../../../../main/registry/model'
import { Button } from '../../common/Button'
import { IconAlert } from '../../../design-system/icons'
import type { TFunction } from '../../../i18n'
import type { NewerAppOffer } from './useNewerAppOffer'

interface NeedsNewerAppLineProps {
  items: NeedsNewerApp[]
  offer: NewerAppOffer
  onUpdate: () => void
  onWebsite: () => void
}

export function NeedsNewerAppLine({ items, offer, onUpdate, onWebsite }: NeedsNewerAppLineProps) {
  const { t } = useI18n()
  const names = [...new Set(items.map((item) => item.name))].join(', ')

  return (
    <div className="store-failed-lists" role="status">
      <div className="store-failed-list">
        <IconAlert size={14} />
        <span>{t('store.newer_app.needed', { items: names })}</span>
        <OfferAction t={t} offer={offer} onUpdate={onUpdate} onWebsite={onWebsite} />
      </div>
    </div>
  )
}

function OfferAction({ t, offer, onUpdate, onWebsite }: { t: TFunction; offer: NewerAppOffer; onUpdate: () => void; onWebsite: () => void }) {
  if (offer.kind === 'found') return <span>{t('store.newer_app.found', { version: offer.version })}</span>
  if (offer.kind === 'website') return <Button size="sm" variant="outline" onClick={onWebsite}>{t('store.newer_app.website')}</Button>

  return <Button size="sm" variant="outline" busy={offer.kind === 'checking'} disabled={offer.kind === 'checking'} onClick={onUpdate}>{t('store.newer_app.update')}</Button>
}
