// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { KeyboardEvent } from 'react'
import type { PluginSource } from '../../../../data/types'
import { useI18n } from '../../../../i18n/context'
import { sourceKey } from '../tabs/sources'
import { isSideloadedSource } from '../derive'
import { isCurrentInstall, type InstalledState } from './rows'
import { VersionRow } from './VersionRow'

interface VersionListProps {
  sources: PluginSource[]
  selectedKey?: string
  installed: InstalledState
  // The variant Install picks on its own, tagged so the user sees it among the rows.
  pickKey?: string
  onSelect: (key: string) => void
  // Removes the user's own .b3 from the app; offered only on rows that are such a file.
  onRemoveLocal?: () => void
}

const ARROW_STEP: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }

function isVersionRow(target: EventTarget): boolean {
  return target instanceof HTMLElement && target.getAttribute('role') === 'radio'
}

function focusRow(list: HTMLElement, index: number) {
  const rows = list.querySelectorAll<HTMLElement>('[role="radio"]')
  rows[index]?.focus()
}

// The plugin's versions as one radio group: the arrow keys move the choice and wrap at the ends. Keys
// pressed on a row's own button (the trash) stay with that button.
export function VersionList({ sources, selectedKey, installed, pickKey, onSelect, onRemoveLocal }: VersionListProps) {
  const { t } = useI18n()
  const keys = sources.map(sourceKey)
  const selectedIndex = keys.indexOf(selectedKey ?? '')
  const focusIndex = Math.max(selectedIndex, 0)
  function moveChoice(event: KeyboardEvent<HTMLDivElement>) {
    const step = ARROW_STEP[event.key]
    if (!step || keys.length === 0 || !isVersionRow(event.target)) return
    event.preventDefault()
    const nextIndex = (focusIndex + step + keys.length) % keys.length
    onSelect(keys[nextIndex])
    focusRow(event.currentTarget, nextIndex)
  }

  return (
    <div className="panel-sources" role="radiogroup" aria-label={t('panel.versions.title')} onKeyDown={moveChoice}>
      {sources.map((source, index) => (
        <VersionRow
          key={keys[index]} source={source} selected={keys[index] === selectedKey} focusable={index === focusIndex}
          isInstalled={isCurrentInstall(source, installed)} isPick={keys[index] === pickKey}
          onSelect={() => onSelect(keys[index])}
          onRemoveLocal={isSideloadedSource(source) ? onRemoveLocal : undefined}
        />
      ))}
    </div>
  )
}
