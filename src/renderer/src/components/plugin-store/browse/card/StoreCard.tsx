// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import type { Plugin } from '../../../../data/types'
import { InstallErrorModal } from '../../panel/gates/InstallErrorModal'
import { RequiredSettingsModal } from '../../panel/gates/RequiredSettingsModal'
import { PluginCard } from './PluginCard'
import { cardProps, type StoreCardContext } from './card-context'
import { useCardInstall } from './useCardInstall'

interface StoreCardProps {
  plugin: Plugin
  ctx: StoreCardContext
  layout: 'grid' | 'list'
  showCategory: boolean
  onOpen: () => void
}

// One plugin's card in the store: its state on the printer, plus the install, update and settings
// steps the card can run on its own with the same ops state the plugin's panel reads.
export function StoreCard({ plugin, ctx, layout, showCategory, onOpen }: StoreCardProps) {
  const card = useCardInstall(plugin, ctx, onOpen)
  const [errorOpen, setErrorOpen] = useState(false)

  return (
    <>
      <PluginCard
        {...cardProps(plugin, ctx)} layout={layout} showCategory={showCategory} onOpen={onOpen}
        onInstall={card.install} onUpdate={card.update} onShowError={() => setErrorOpen(true)}
        ops={{ phase: card.phase, stepLabel: card.stepLabel }} uploadPercent={card.uploadPercent}
        awaitingSettings={card.awaitingSettings} justInstalled={card.justInstalled} queued={card.queued}
        autoUpdate={ctx.autoUpdatedIds?.includes(plugin.id)} depTitles={card.depTitles.length > 0 ? card.depTitles : undefined}
      />
      {card.awaitingSettings && (
        <RequiredSettingsModal pluginTitle={plugin.title} category={plugin.category} fields={card.requiredFields} onSubmit={card.submitSettings} onCancel={card.cancelSettings} />
      )}
      {errorOpen && card.phase === 'error' && (
        <InstallErrorModal plugin={plugin} kind={card.errorKind} errorMsg={card.errorMessage} onRetry={card.retry} onClose={() => setErrorOpen(false)} />
      )}
    </>
  )
}
