// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { KeyboardEvent } from 'react'
import type { Plugin } from '../../../../data/types'
import { useI18n } from '../../../../i18n/context'
import cx from '../../../../utils/cx'
import { isSideloaded, hasReleaseNotes, hasLicenceInfo } from '../derive'

const ARROW_STEP: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 }

export type DetailTab = 'overview' | 'versions' | 'doc' | 'config' | 'changelog' | 'license' | 'log' | 'captured'

const TAB_LABEL: Record<DetailTab, string> = {
  overview: 'panel.tab.overview',
  versions: 'panel.tab.versions',
  doc: 'panel.tab.docs',
  config: 'panel.tab.config',
  changelog: 'panel.tab.changelog',
  license: 'panel.tab.licence',
  log: 'panel.tab.log',
  captured: 'store.tab_captured',
}

export function PanelTabs({ tabs, active, onTab }: { tabs: DetailTab[]; active: DetailTab; onTab: (next: DetailTab) => void }) {
  const { t } = useI18n()

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    const step = ARROW_STEP[event.key]
    if (!step) return
    event.preventDefault()
    onTab(tabs[(tabs.indexOf(active) + step + tabs.length) % tabs.length])
  }

  return (
    <div className="panel-tabs" role="tablist" onKeyDown={handleKey}>
      {tabs.map((tabId) => (
        <button
          key={tabId}
          type="button"
          role="tab"
          aria-selected={tabId === active}
          tabIndex={tabId === active ? 0 : -1}
          className={cx('panel-tab', tabId === active && 'active')}
          onClick={() => onTab(tabId)}
        >
          {t(TAB_LABEL[tabId])}
        </button>
      ))}
    </div>
  )
}

export function detailTabs(plugin: Plugin, hasLog: boolean, hasCaptured: boolean, installed: boolean, installedVersion?: string, installedSource?: string): DetailTab[] {
  // Sideloaded packages always get a Doc tab: it renders their local README, or "no documentation".
  const hasDoc = !!plugin.doc || !!plugin.homepage || isSideloaded(plugin)
  const hasConfig = !!plugin.config
  const hasChangelog = hasReleaseNotes(plugin)
  const hasLicence = hasLicenceInfo(plugin)
  // Show Versions when there is something to reconcile: the catalog offers this plugin more than once,
  // OR the install on the printer is not cleanly the single listed source at the same version. That
  // covers a version mismatch AND an install whose source is not in the catalog (installed from an
  // older bundle or a source no longer listed) so the user can always see and act on what they have.
  // A clean install matching the single listed source at the same version has nothing to reconcile.
  const installedLinked = !!installedSource && plugin.sources.some((source) => source.registryUrl === installedSource)
  const needsReconcile = installed && !!installedVersion && (installedVersion !== plugin.version || !installedLinked)
  const hasVersions = plugin.sources.length > 1 || needsReconcile

  return (['overview', 'versions', 'doc', 'config', 'changelog', 'license', 'log', 'captured'] as DetailTab[]).filter((tabId) =>
    tabId === 'overview' || (tabId === 'versions' && hasVersions) || (tabId === 'doc' && hasDoc)
    || (tabId === 'config' && hasConfig) || (tabId === 'changelog' && hasChangelog) || (tabId === 'license' && hasLicence)
    || (tabId === 'log' && hasLog) || (tabId === 'captured' && hasCaptured))
}
