// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react'
import type { PluginSource } from '../../../../data/types'
import { useI18n } from '../../../../i18n/context'
import { OnPrinterRow } from './OnPrinterRow'
import { showsOnPrinterRow, type InstalledState } from './rows'
import { VersionList } from './VersionList'

interface VersionsSectionProps {
  // The rows to list, already in the order and filter the caller wants.
  sources: PluginSource[]
  // Every row the plugin offers: the build on the printer gets its own row only when none of them is
  // that build, whatever the filter shows.
  allSources: PluginSource[]
  selectedKey?: string
  installed: InstalledState
  pickKey?: string
  onSelect: (key: string) => void
  onRemoveLocal?: () => void
  // A control beside the title (the show-all toggle).
  headAction?: ReactNode
  // Controls between the hint and the rows (the channel filter).
  children?: ReactNode
}

function installedListLabel(sources: PluginSource[], installed: InstalledState): string | undefined {
  return sources.find((source) => source.registryUrl === installed.installedSource)?.label
}

// The list of versions a plugin offers, titled, with the build on the printer when no row offers it.
export function VersionsSection({ sources, allSources, selectedKey, installed, pickKey, onSelect, onRemoveLocal, headAction, children }: VersionsSectionProps) {
  const { t } = useI18n()

  return (
    <section className="panel-sources">
      <div className="panel-section-head">
        <span className="panel-sources-title">{t('panel.versions.title')}</span>
        {headAction}
      </div>
      <div className="panel-sources-hint">{t('panel.versions.hint')}</div>
      {children}
      {showsOnPrinterRow(allSources, installed) && installed.installedVersion && (
        <OnPrinterRow version={installed.installedVersion} channel={installed.installedChannel} sourceLabel={installedListLabel(allSources, installed)} />
      )}
      <VersionList sources={sources} selectedKey={selectedKey} installed={installed} pickKey={pickKey} onSelect={onSelect} onRemoveLocal={onRemoveLocal} />
    </section>
  )
}
