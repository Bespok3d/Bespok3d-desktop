// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useStoreOpsContext } from '../ops/context'
import { useState, useEffect } from 'react'
import type { Plugin, Printer, ReleaseChannel, PluginConfigField } from '../../../data/types'
import type { PluginVarsSave, ScopeChoice } from '../../../data/plugin-vars'
import { useI18n } from '../../../i18n/context'
import { IconClose } from '../../../design-system/icons'
import { Markdown } from '../../common/content/Markdown'
import { docAssetsFor } from '../../../data/catalog/shape'
import { useCatalog } from '../../../data/catalog'
import { pluginWithPrinterName } from '../../../data/printer-name-default'
import { usePanelPrimary } from './use-panel-primary'
import { usePluginOps, type UsePluginOpsResult } from '../../../hooks/pluginOps'
import { InstallZone, HistoryZone, InstallLogView, InstallRunModal } from './install-log'
import type { PluginHistoryEntry } from '../state'
import { resolveMissingDeps, installedDependents, installedConflicts } from '../../../data/deps'
import { httpPortError } from '../../../data/ports'
import { useVariantSelection } from './versions/selection'
import { VersionsTab } from './versions/VersionsTab'
import { usePanelActions } from './actions'
import { PanelConfigArea } from '../config/config-form'
import { usePanelConfigState } from './tabs/config-tab'
import { Button } from '../../common/Button'
import { Modal } from '../../common/overlay/Modal'
import { CapturesView } from './tabs/CapturesView'
import { PanelHead } from './head'
import { PanelBody } from './tabs/overview'
import { PanelTabs, detailTabs, type DetailTab } from './tabs'
import { installStep } from './install-step'
import { PanelDoc } from './tabs/doc'
import { PanelLicence } from './tabs/licence'
import { PanelFoot } from './foot'
import { useReleasedDoc } from './released-doc'
import { PanelGates, useLocalRemove } from './gates'
import { DEFAULT_PRIMARY_CHANNEL } from '../../../data/channels'
import { isOrphan, isSideloaded, isSwitchingVariant, isSameChannelUpdate, installGate, daemonFloorVerdict, hasReleaseNotes, pluginAsPickedVersion, headRootFlag } from './derive'

interface PluginPanelProps {
  plugin: Plugin
  printer?: Printer | null
  installed: boolean
  deactivated?: boolean
  hasUpdate: boolean
  printerId?: string
  printActive?: boolean
  blockedActions?: string[]
  daemonVersion?: string
  installedSource?: string
  installedVersion?: string
  installedChannel?: ReleaseChannel
  // The user's channel choices for this plugin: the global default, the effective ceiling (default or
  // per-plugin override), the global opt-outs, and a setter for the per-plugin override.
  primaryChannel?: ReleaseChannel
  channelCeiling?: ReleaseChannel
  disabledChannels?: ReleaseChannel[]
  onChannelPref?: (channel: ReleaseChannel) => void
  // The per-plugin channel when the user set one, and the way back to the default.
  channelOverride?: ReleaseChannel
  onResetChannelPref?: () => void
  // Whether new versions of this plugin install on their own, and its setter.
  autoUpdate?: boolean
  onAutoUpdateChange?: (on: boolean) => void
  allInstalledIds?: string[]
  // The printer-resolved flat view of the saved vars (reads), the scope-aware save path (writes),
  // and the per-field effective-scope resolver (presets the scope control); all bound to the
  // selected printer by App.
  savedPluginVars?: Record<string, string>
  onSaveVars?: (save: PluginVarsSave) => void
  scopeFor?: (field: PluginConfigField) => ScopeChoice
  // Truth-ladder tier 2 for this plugin, from the printer record: the vars this computer last sent
  // and the ISO timestamp of that send. Shown with a stale marker when the live read is unavailable.
  appliedVars?: Record<string, string>
  appliedVarsAt?: string
  onClose: () => void
  onOperationDone?: (ids: string[], pluginId: string, action: 'install' | 'uninstall', log?: InstallLog) => void
  history?: PluginHistoryEntry[]
  // The last install log persisted on the printer record, used so the Install-log tab survives an app
  // restart (the in-memory history is empty on a fresh load).
  installedLog?: InstallLog
  // Detail tab to open on (e.g. from a b3d:// doc link); falls back to overview when not a real tab.
  initialTab?: string
  // Variant to select on open (a sourceKey), e.g. the list an update notice names; ignored when the
  // plugin no longer offers it.
  initialVariantKey?: string
}

function PanelChangelog({ plugin }: { plugin: Plugin }) {
  const changelog = useReleasedDoc(plugin.changelogUrl, plugin.changelog)

  return (
    <div className="prose">
      <Markdown source={changelog ?? ''} assets={docAssetsFor(plugin.id)} />
    </div>
  )
}

function PanelLog({ log, pluginName }: { log: InstallLog; pluginName: string }) {
  const { t } = useI18n()

  return (
    <div className="panel-body panel-log">
      <div className="panel-log-caption">{t('install.log.tab_caption', { name: pluginName })}</div>
      <InstallLogView log={log} />
    </div>
  )
}

// The status strips below the tab content: the persistent live install bar (any tab), and the
// post-install report / history shown on the overview tab.
function PanelZones({ activeTab, ops, uploadPercent, activeLog, showOverviewLog, showHistoryZone, history, pluginName, onOpenRun }: {
  activeTab: DetailTab; ops: UsePluginOpsResult; uploadPercent?: number; activeLog?: InstallLog
  showOverviewLog: boolean; showHistoryZone: boolean; history?: PluginHistoryEntry[]; pluginName: string
  onOpenRun: () => void
}) {
  return (
    <>
      {activeTab === 'log' && activeLog && <PanelLog log={activeLog} pluginName={pluginName} />}
      {activeTab === 'overview' && showOverviewLog && (
        <InstallZone phase="idle" stepLabel="" log={activeLog ?? null} pluginName={pluginName} />
      )}
      {activeTab === 'overview' && showHistoryZone && history && (
        <HistoryZone history={history} pluginName={pluginName} />
      )}
      {ops.phase === 'working' && (
        <InstallZone phase="working" stepLabel={ops.stepLabel} log={null} pluginName={pluginName} uploadPercent={uploadPercent} onOpenLive={onOpenRun} />
      )}
    </>
  )
}

// The run modal auto-opens when an install starts and stays open through completion until the user
// dismisses it. Depending only on ops.phase means a mid-install close is not undone on re-render.
function useRunModalState(phase: UsePluginOpsResult['phase']): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(false)
  useEffect(() => { if (phase === 'working') setOpen(true) }, [phase])

  return [open, setOpen]
}

// The open tab, and every tab the user has opened in this panel, so an Install click knows which steps
// before it the user has already been shown.
function usePanelTab(startTab: DetailTab): { tab: DetailTab; openedTabs: DetailTab[]; openTab: (next: DetailTab) => void } {
  const [tab, setTab] = useState<DetailTab>(startTab)
  const [openedTabs, setOpenedTabs] = useState<DetailTab[]>([startTab])
  function openTab(next: DetailTab) {
    setTab(next)
    setOpenedTabs((opened) => (opened.includes(next) ? opened : [...opened, next]))
  }

  return { tab, openedTabs, openTab }
}

function PanelRunModal({ ops, open, pluginName, printerId, onClose }: {
  ops: UsePluginOpsResult; open: boolean; pluginName: string; printerId?: string; onClose: () => void
}) {
  if (!open || ops.phase === 'error' || (ops.phase !== 'working' && !ops.log)) return null

  return <InstallRunModal phase={ops.phase} steps={ops.steps} log={ops.log} pluginName={pluginName} printerId={printerId} onClose={onClose} />
}

// Live captures for the Captured tab: seed from the persisted history, then watch the daemon feed.
// Main pushes the full deduped list per event, so we just replace state. A plugin with no declared
// log (or not installed) is not watched.
function usePluginLog(printerId: string | undefined, plugin: Plugin, installed: boolean): string[] {
  const [captures, setCaptures] = useState<string[]>([])
  const enabled = installed && !!plugin.log
  const pluginId = plugin.id
  useEffect(() => {
    if (!enabled || !printerId) { setCaptures([]);

 return }
    window.b3d.store.pluginCaptures(printerId, pluginId).then(setCaptures).catch(() => setCaptures([]))
    window.b3d.store.watchPluginLog(printerId, pluginId)
    const unsubscribe = window.b3d.store.onPluginLog((event) => {
      if (event.printerId !== printerId || event.pluginId !== pluginId) return
      setCaptures(event.captures)
    })

    return () => {
      unsubscribe()
      window.b3d.store.unwatchPluginLog(printerId, pluginId)
    }
  }, [printerId, pluginId, enabled])

  return captures
}

// Owns the live-log watch so it runs only while the Captured tab is open (rendered only when the
// plugin declares a log and is installed).
function CapturedTab({ printerId, plugin, installed }: { printerId?: string; plugin: Plugin; installed: boolean }) {
  return <CapturesView captures={usePluginLog(printerId, plugin, installed)} />
}

interface PanelLogs {
  sessionLog?: InstallLog
  activeLog?: InstallLog
  hasLog: boolean
  showHistoryZone: boolean
}

// sessionLog is this session's fresh install (drives the one-off "View report" strip on overview);
// activeLog adds the persisted log so the Log TAB still has content after an app restart.
function panelLogs(ops: UsePluginOpsResult, history: PluginHistoryEntry[] | undefined, installedLog: InstallLog | undefined, installed: boolean): PanelLogs {
  const lastInstallEntry = [...(history ?? [])].reverse().find((historyEntry) => historyEntry.action === 'install')
  const sessionLog = ops.log ?? lastInstallEntry?.log
  const activeLog = sessionLog ?? installedLog

  return {
    sessionLog,
    activeLog,
    hasLog: installed && activeLog != null,
    showHistoryZone: !installed && (history?.length ?? 0) > 0 && ops.phase === 'idle',
  }
}

// Removing a sideloaded copy can reach several printers; only the selected one feeds this store view.
function useSideloadedRemove(pluginId: string, printerId: string | undefined, onOperationDone: (ids: string[], pluginId: string, action: 'uninstall') => void, onClose: () => void) {
  const { refresh } = useCatalog()
  function refreshAfterLocalRemove(removedFrom: LocalRemoveResult['removedFrom']) {
    refresh()
    const selected = removedFrom.find((entry) => entry.printerId === printerId)
    if (selected) onOperationDone(selected.installedIds, pluginId, 'uninstall')
  }

  return useLocalRemove(pluginId, { onSettled: refreshAfterLocalRemove, onDone: onClose })
}

export function PluginPanel({ plugin, printer, installed, deactivated, hasUpdate, printerId, printActive, blockedActions, daemonVersion, installedSource, installedVersion, installedChannel, primaryChannel, channelCeiling, disabledChannels, onChannelPref, channelOverride, onResetChannelPref, autoUpdate, onAutoUpdateChange, allInstalledIds, savedPluginVars, onSaveVars, scopeFor, appliedVars, appliedVarsAt, onClose, onOperationDone, history, installedLog, initialTab, initialVariantKey }: PluginPanelProps) {
  const { t } = useI18n()
  const { plugins } = useCatalog()
  const ceiling = channelCeiling ?? primaryChannel ?? DEFAULT_PRIMARY_CHANNEL
  const installedState = { installedSource, installedChannel, installedVersion }
  const { selectedKey, selectedVariant, selectKey, selectVariant } = useVariantSelection(plugin, ceiling, disabledChannels ?? [], installedSource, installedChannel, initialVariantKey)
  // Everything about settings reads the picked version, not the merged listing: the fields shown, the
  // install gate's "is it filled in", and whether there is a Config tab at all.
  const picked = pluginWithPrinterName(pluginAsPickedVersion(plugin, selectedVariant), printer?.nick)
  const multiFields = picked.config
  const configState = usePanelConfigState({ plugin: picked, plugins, installed, installedIds: allInstalledIds ?? [], savedVars: savedPluginVars, printerId, scopeFor, onSaveVars })
  const { multiVars, multiScopes, portClaim } = configState
  // A deep link can request a starting tab; else on an update open straight to the changelog so the
  // user sees what changed before updating. An unavailable tab is corrected by the activeTab guard.
  const { tab, openedTabs, openTab } = usePanelTab((initialTab as DetailTab) ?? (hasUpdate && hasReleaseNotes(picked) ? 'changelog' : 'overview'))
  const installVars = multiFields ? configState.sendVars : undefined
  const portProblem = httpPortError(multiFields ?? [], installVars ?? {})
  const missingDeps = resolveMissingDeps(plugins, plugin.id, allInstalledIds ?? [])
  const dependents = installed ? installedDependents(plugins, plugin.id, allInstalledIds ?? []) : []
  const conflicts = installed ? [] : installedConflicts(plugins, plugin.id, allInstalledIds ?? [])
  const daemonFloor = daemonFloorVerdict(plugin, daemonVersion)
  const { block } = installGate(t, picked, { multiVars, printerId, conflicts, portProblem, printActive: !!printActive, blockedActions: blockedActions ?? [], daemonFloorUnmet: daemonFloor.floorUnmet })
  // A completed install persists the vars it sent into the preference store (under each field's
  // chosen scope), so the next printer's form starts from what the user actually picked.
  function handleOperationDone(ids: string[], pluginId: string, action: 'install' | 'uninstall', log?: InstallLog) {
    if (action === 'install' && pluginId === plugin.id) configState.persistInstallVars()
    onOperationDone?.(ids, pluginId, action, log)
  }
  const localRemove = useSideloadedRemove(plugin.id, printerId, handleOperationDone, onClose)
  const standaloneOps = usePluginOps(handleOperationDone)
  const storeOps = useStoreOpsContext()
  const ops = storeOps ? storeOps.opsFor(plugin.id, () => configState.persistInstallVars()) : standaloneOps
  const [runOpen, setRunOpen] = useRunModalState(ops.phase)
  const actions = usePanelActions({ ops, printerId, pluginId: plugin.id, installVars, missingDeps, dependents, warnDaemonUnknown: daemonFloor.versionUnknown, selectedSource: selectedVariant?.registryUrl, selectedChannel: selectedVariant?.channel, beforeInstall: () => configState.claimFormPort(installVars ?? {}) })
  const switching = isSwitchingVariant(installed, selectedVariant, installedSource, installedChannel, installedVersion)
  const newerSameChannel = installed && isSameChannelUpdate(plugin, selectedVariant, installedState)
  const { sessionLog, activeLog, hasLog, showHistoryZone } = panelLogs(ops, history, installedLog, installed)
  const hasUnseenSettings = configState.unseenSettings.length > 0 || configState.heldValuesPending
  function clickInstall() {
    const step = installStep(plugin, [...openedTabs, activeTab], hasUnseenSettings)
    if (step === 'install') actions.requestInstall()
    else openTab(step)
  }
  const { installQueued, handlePrimary } = usePanelPrimary({ storeOps, pluginId: plugin.id, printerId, printActive: !!printActive, installVars, missingDeps, variant: selectedVariant, persistInstallVars: configState.persistInstallVars, runInstall: clickInstall })
  const tabs = detailTabs(picked, hasLog, installed && !!plugin.log, installed, installedVersion, installedSource)
  // Keep the tabs through an install (was hidden while working, which made Doc/Config vanish); the
  // live status is shown as its own persistent strip below, so it does not need the overview tab.
  const showTabs = tabs.length > 1
  const activeTab: DetailTab = showTabs && tabs.includes(tab) ? tab : 'overview'

  return (
    <>
      <Modal onClose={onClose} surfaceClassName="plugin-modal">
        <Button variant="ghost" icon className="panel-close" onClick={onClose} aria-label={t('btn.close')}><IconClose size={16} /></Button>
        <PanelHead plugin={plugin} declaresRoot={headRootFlag(plugin, picked, installed ? { version: installedVersion, source: installedSource } : null)} installed={installed} deactivated={deactivated} hasUpdate={hasUpdate} installedVersion={installedVersion} installedChannel={installedChannel} packageTrust={printer?.installedPackageTrust?.[plugin.id]} />
        {showTabs && <PanelTabs tabs={tabs} active={activeTab} onTab={openTab} />}
        <div className="panel-scroll">
          {activeTab === 'overview' && <PanelBody plugin={picked} missingDeps={missingDeps} installed={installed} autoUpdate={autoUpdate} onAutoUpdateChange={onAutoUpdateChange} />}
          {activeTab === 'versions' && (
            <VersionsTab plugin={plugin} selectedKey={selectedKey} installed={installedState} ceiling={ceiling} primaryChannel={primaryChannel ?? DEFAULT_PRIMARY_CHANNEL} disabledChannels={disabledChannels ?? []} channelOverride={channelOverride}
              onSelect={selectKey} onSelectVariant={selectVariant} onChannelPref={onChannelPref} onResetChannelPref={onResetChannelPref} onRemoveLocal={isSideloaded(plugin) ? localRemove.request : undefined} />
          )}
          {activeTab === 'doc' && <PanelDoc plugin={picked} />}
          {activeTab === 'config' && (
            <PanelConfigArea
              plugin={picked} installed={installed} printerId={printerId} printerSelected={!!printer} portClaim={portClaim}
              appliedVars={appliedVars} appliedVarsAt={appliedVarsAt} multiVars={multiVars} newSettings={configState.newSettings}
              scopes={multiScopes} onScopeChange={configState.setFieldScope} onApplied={configState.saveConfigVars}
              onMultiVars={configState.setMultiVars}
            />
          )}
          {activeTab === 'changelog' && <PanelChangelog plugin={picked} />}
          {activeTab === 'license' && <PanelLicence plugin={plugin} />}
          {activeTab === 'captured' && <CapturedTab printerId={printerId} plugin={plugin} installed={installed} />}
          <PanelZones
            activeTab={activeTab} ops={ops} uploadPercent={storeOps?.uploadPercentFor(plugin.id)} activeLog={activeLog} showOverviewLog={installed && sessionLog != null && ops.phase === 'idle'}
            showHistoryZone={showHistoryZone} history={history} pluginName={plugin.title} onOpenRun={() => setRunOpen(true)}
          />
        </div>
        <PanelFoot
          ops={ops} installed={installed} systemPackage={plugin.systemPackage === true} hasUpdate={hasUpdate} newerSameChannel={newerSameChannel} switching={switching}
          orphan={isOrphan(plugin)} dependents={dependents} block={block} printActive={!!printActive} installQueued={installQueued}
          onPrimary={handlePrimary} onUninstall={actions.uninstall} onConfigure={() => openTab('config')} onClose={onClose}
        />
      </Modal>
      <PanelGates plugin={plugin} printer={printer} ops={ops} dependents={dependents} actions={actions} localRemove={localRemove} onClose={onClose} />
      <PanelRunModal ops={ops} open={runOpen} pluginName={plugin.title} printerId={printerId} onClose={() => setRunOpen(false)} />
    </>
  )
}
