// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import type { Plugin } from '../../../data/types'
import type { ScopeChoice } from '../../../data/plugin-vars'
import { seedFieldScopes } from '../../../data/plugin-vars'
import { useI18n } from '../../../i18n/context'
import { splitByBatchGate } from '../batch-gate'
import { useSelectMode } from './useSelectMode'
import { installablePlugins, membersWithMissingDeps, pluginsWithSettings, gatedInstallSpecs, batchStartingValues, capturedConfigFields, unambiguousCapturedValues } from './batch-install'
import type { BatchInstallContext, CapturedPluginValues } from './batch-install'
import { installedUiPortHolders } from './batch-ports'
import type { PortHolder } from './batch-ports'

interface BatchInstallDeps extends BatchInstallContext {
  deactivatedIds: string[]
}

export interface BatchInstall {
  active: boolean
  selectedIds: string[]
  installableIds: string[]
  // Non-null while the settings screen is open.
  configPlugins: Plugin[] | null
  // What each plugin on that screen would install with, its starting values.
  configStartValues: CapturedPluginValues
  // The web ports installed UIs hold, which that screen refuses for a member.
  configPortHolders: PortHolder[]
  // The capture screen's per-field scope choices: seeded from the manifest hints when the screen
  // opens, flipped in the modal, and persisted only when the capture is confirmed (a cancelled
  // batch saves nothing, values and scopes alike).
  configScopes: Record<string, ScopeChoice>
  setConfigScope: (fieldKey: string, choice: ScopeChoice) => void
  enter: () => void
  exit: () => void
  toggle: (pluginId: string) => void
  clear: () => void
  begin: () => void
  cancelConfig: () => void
  confirmConfig: (captured: CapturedPluginValues) => void
}

// The multi-select-and-install flow as one hook: track the selection, and on "Install selected" either
// open the settings screen or, when no selected plugin has a setting, run the batch directly.
// The batch itself rides the daemon's update_batch, so the whole set restarts services only once.
export function useBatchInstall(deps: BatchInstallDeps): BatchInstall {
  const [configPlugins, setConfigPlugins] = useState<Plugin[] | null>(null)
  const [configScopes, setConfigScopes] = useState<Record<string, ScopeChoice>>({})
  const [configStartValues, setConfigStartValues] = useState<CapturedPluginValues>({})
  const select = useSelectMode(() => setConfigPlugins(null))
  const { t } = useI18n()
  // Only what a single install would accept right now can be picked, so the batch cannot offer the
  // user a plugin the plugin panel would have refused.
  const installableIds = splitByBatchGate(t, installablePlugins(deps.catalogPlugins, deps.installedIds, deps.deactivatedIds), deps)
    .eligible.map((plugin) => plugin.id)

  function run(captured: CapturedPluginValues = {}) {
    const members = membersWithMissingDeps(deps.catalogPlugins, select.selectedIds, deps.installedIds)
    const specs = gatedInstallSpecs(t, members.map((member) => member.id), deps, captured)
    if (deps.printerId && deps.onInstallSelected && specs.length > 0) deps.onInstallSelected(deps.printerId, specs)
    select.exit()
  }
  function begin() {
    const members = membersWithMissingDeps(deps.catalogPlugins, select.selectedIds, deps.installedIds)
    const withSettings = pluginsWithSettings(members)
    if (withSettings.length > 0) {
      setConfigPlugins(withSettings)
      setConfigScopes(seedFieldScopes(capturedConfigFields(withSettings), deps.scopeFor))
      setConfigStartValues(batchStartingValues(members.map((member) => member.id), deps))

      return
    }
    run()
  }
  function setConfigScope(fieldKey: string, choice: ScopeChoice) {
    setConfigScopes((current) => ({ ...current, [fieldKey]: choice }))
  }
  function confirmConfig(captured: CapturedPluginValues) {
    const uniqueValues = unambiguousCapturedValues(captured)
    deps.onSaveVars?.({ values: uniqueValues, fields: capturedConfigFields(configPlugins ?? []).filter((field) => field.key in uniqueValues), scopeChoices: configScopes })
    run(captured)
  }

  return {
    active: select.active, selectedIds: select.selectedIds, installableIds, configPlugins, configStartValues, configPortHolders: installedUiPortHolders(deps), configScopes, setConfigScope,
    enter: select.enter, exit: select.exit, toggle: select.toggle, clear: select.clear,
    begin, cancelConfig: () => setConfigPlugins(null), confirmConfig,
  }
}
