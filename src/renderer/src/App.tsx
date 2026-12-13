// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect } from 'react'
import { I18nProvider } from './i18n/context'
import { CatalogProvider } from './data/catalog'
import { Header } from './components/header'
import { Settings, type Section } from './components/settings'
import { FirstRun } from './components/FirstRun'
import { PluginStore } from './components/plugin-store'
import { LocalDropZone } from './components/LocalDropZone'
import { Create, ModeBar } from './components/create'
import { PrinterBanners } from './components/printer-banners'
import { PrinterNotices } from './components/migration/PrinterNotices'
import { usePrinterSync, useMdnsDiscovery } from './hooks/printers'
import { useAdapterViews } from './hooks/adapters'
import { useDisplayPrefs } from './hooks/displayPrefs'
import { useAppI18n } from './app/locale'
import { useAppCallbacks } from './app/callbacks'
import { useB3dDeepLinks } from './app/deep-links'
import { usePaneSelection } from './app/pane-selection'
import { usePluginVars } from './app/plugin-vars'
import { useMenuOpensSettings } from './app/menu-settings'
import { printerKeyFor } from './data/plugin-vars'
import { useAppAutoUpdate } from './components/auto-update/useAppAutoUpdate'
import { PrintStateWatcher } from './components/auto-update/PrintStateWatcher'
import { AppModals } from './app/AppModals'
import { InstallGateContext } from './hooks/installGate'
import { AddressCheckPrinterContext } from './components/plugin-store/config/address-check-printer'
import { managedPrinterId } from './data/printers'
import { showsUnreleasedFeatures } from './utils/unreleased-features'

function AppShell() {
  const { i18n, localePref, setLocalePref } = useAppI18n()
  const { theme, setTheme, setThemeOverride, resolved, density, setDensity, storeGrouped, setStoreGrouped } = useDisplayPrefs()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsPane, setSettingsPane] = useState<Section | undefined>(undefined)
  const { mode, setMode, focusPluginId, focusView, openPluginPage, clearPluginFocus } = usePaneSelection()
  const [workbenchLayout, setWorkbenchLayout] = useState<'A' | 'B'>('A')
  useMenuOpensSettings((pane) => { setSettingsPane(pane); setSettingsOpen(true) })
  function loadWorkbenchLayout() {
    window.b3d.settings.get().then((settings) => setWorkbenchLayout(settings.workbenchLayout))
  }
  useEffect(loadWorkbenchLayout, [])
  function closeSettings() {
    setSettingsOpen(false)
    loadWorkbenchLayout()
  }
  const { printers, setPrinters, selectedId, setSelectedId, handleRemovePrinter, handleUpdatePrinterIcon, handleSetCustomSshCredentials } = usePrinterSync()
  const { discovered, setDiscovered } = useMdnsDiscovery(setPrinters)
  const { icons: adapterIcons, titles: adapterTitles, jinniOffers } = useAdapterViews()
  const actions = useAppCallbacks(printers, setPrinters, setSelectedId, setDiscovered, handleRemovePrinter)
  const selectedPrinter = printers.find((printer) => printer.id === selectedId) ?? null
  const pluginVars = usePluginVars(printers)
  const { autoUpdateOutcomes, reportPrintState } = useAppAutoUpdate({ printers, setPrinters, savedVarsOf: pluginVars.viewFor, appBusy: actions.updatingAll || actions.installingBatch || actions.uninstallingBatch || actions.installGate.step !== 'idle' })
  const selectedPrinterKey = selectedPrinter ? printerKeyFor(selectedPrinter) : undefined
  const savedPluginVars = pluginVars.viewFor(selectedPrinterKey)
  useB3dDeepLinks({ printers, openPlugin: openPluginPage, openRepos: () => { setSettingsPane('repos'); setSettingsOpen(true) }, selectPrinter: setSelectedId })
  function mainPane() {
    if (printers.length === 0) return <FirstRun discovered={discovered} onOpenAdd={actions.openAdd} onOpenManual={actions.openManual} onRescan={actions.handleRescan} />
    if (mode === 'create') return <Create printer={selectedPrinter} layout={workbenchLayout} onSetLayout={(next) => { setWorkbenchLayout(next); window.b3d.settings.set({ workbenchLayout: next }) }} />

    return <PluginStore printer={selectedPrinter} density={density} grouped={storeGrouped} onPrinterUpdate={setPrinters} savedPluginVars={savedPluginVars} onSaveVars={(save) => pluginVars.saveFor(selectedPrinterKey, save)} scopeFor={(field) => pluginVars.scopeFor(selectedPrinterKey, field)} onUpdateAll={actions.handleUpdateAll} updatingAll={actions.updatingAll} onInstallSelected={actions.handleInstallBatch} installingSelected={actions.installingBatch} onUninstallSelected={actions.handleUninstallBatch} onMigrateSelected={actions.handleMigrateBatch} uninstallingSelected={actions.uninstallingBatch} focusPluginId={focusPluginId} focusView={focusView} onFocusHandled={clearPluginFocus} onConnectGitHub={() => { setSettingsPane('git-host'); setSettingsOpen(true) }} />
  }

  return (
    <I18nProvider value={i18n}>
      <InstallGateContext.Provider value={actions.installGate.beforeInstall}><AddressCheckPrinterContext.Provider value={managedPrinterId(selectedPrinter)}>
      {printers.map((printer) => <PrintStateWatcher key={printer.id} printer={printer} onStatus={reportPrintState} />)}
      <LocalDropZone selectedPrinter={selectedPrinter} onInstall={openPluginPage} />
      <div className="app" data-theme={resolved} data-platform={window.b3d.platform}>
        <Header
          theme={resolved}
          onToggleTheme={() => setThemeOverride(resolved === 'light' ? 'dark' : 'light')}
          onOpenSettings={() => { setSettingsPane(undefined); setSettingsOpen(true) }}
          onOpenSettingsPane={(pane) => { setSettingsPane(pane); setSettingsOpen(true) }}
          onOpenPlugin={openPluginPage}
          installedVersions={selectedPrinter?.installedVersions ?? {}}
          installedSources={selectedPrinter?.installedSources ?? {}} installedFingerprints={selectedPrinter?.installedFingerprints} autoUpdateOutcomes={autoUpdateOutcomes}
          printers={printers} selectedId={selectedId} adapterIcons={adapterIcons} adapterTitles={adapterTitles} adapterJinniOffers={jinniOffers} savedPluginVars={savedPluginVars} onSelect={setSelectedId}
          onAddPrinter={actions.openAdd} onUpdateDaemon={actions.handleUpdateDaemon} onUpdateJinni={actions.handleUpdateJinni} onUpdateAll={actions.handleUpdateAll}
          installingCount={0} empty={printers.length === 0}
        />
        {printers.length > 0 && showsUnreleasedFeatures() && <ModeBar mode={mode} onModeChange={setMode} printerName={selectedPrinter?.nick} />}
        <PrinterNotices printer={selectedPrinter} savedPluginVars={savedPluginVars} onUpdateDaemon={actions.handleUpdateDaemon} onMigrate={actions.handleMigrateBatch}
          standingBanners={<PrinterBanners selectedPrinter={selectedPrinter} bundledJinniOffer={selectedPrinter ? jinniOffers[selectedPrinter.adapter] : undefined} onRepair={actions.handleRepairPrinter} onRecover={actions.handleRecoverPrinter} onReactivate={actions.handleReactivatePrinter} onRecoverDrift={actions.handleRecoverDrift} onUpdateJinni={actions.handleUpdateJinni} onReboot={actions.handleReboot} onAccess={actions.handleEnrollPrinter} />}
        />
        <div className="u-fill">
          {mainPane()}
        </div>
        {settingsOpen && (
          <Settings
            onClose={closeSettings}
            initialPane={settingsPane}
            printers={printers} onAddPrinter={actions.openAdd}
            onRemovePrinter={handleRemovePrinter} onUpdatePrinterIcon={handleUpdatePrinterIcon}
            onEnrollPrinter={actions.handleEnrollPrinter} onRepairPrinter={actions.handleRepairPrinter}
            onRecoverPrinter={actions.handleRecoverPrinter} onReinstallPlugins={actions.handleRecoverDrift}
            onViewEnrollmentLog={actions.handleViewEnrollmentLog}
            onUpdateDaemon={actions.handleUpdateDaemon} onUpdateJinni={actions.handleUpdateJinni} onDeactivatePrinter={actions.handleDeactivatePrinter}
            onReactivatePrinter={actions.handleReactivatePrinter} onUninstallPrinter={actions.handleUninstallPrinter}
            onSetCustomSshCredentials={handleSetCustomSshCredentials}
            theme={theme} onSetTheme={(next) => { setThemeOverride(null); setTheme(next) }} density={density} onSetDensity={setDensity}
            storeGrouped={storeGrouped} onSetStoreGrouped={setStoreGrouped}
            localePref={localePref} onSetLocale={setLocalePref}
            selectedPrinter={selectedPrinter} scopedPluginVars={pluginVars.scopedVars} onScopedPluginVarsChange={pluginVars.setScopedVars}
            onOpenPlugin={(pluginId) => { closeSettings(); openPluginPage(pluginId) }}
          />
        )}
        <AppModals actions={actions} discovered={discovered} existingPrinters={printers} onOpenPlugin={openPluginPage} />
      </div>
      </AddressCheckPrinterContext.Provider></InstallGateContext.Provider>
    </I18nProvider>
  )
}

// The catalog wraps the whole shell so the header's adapter icons and titles are read again after
// every catalog read, the same as the screens inside it.
function App() {
  return <CatalogProvider><AppShell /></CatalogProvider>
}

export default App
