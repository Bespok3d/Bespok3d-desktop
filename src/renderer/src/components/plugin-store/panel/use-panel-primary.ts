// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PluginSource } from '../../../data/types'
import type { StoreOps } from '../ops/useStoreOps'

interface PanelPrimaryInput {
  storeOps: StoreOps | null
  pluginId: string
  printerId?: string
  printActive: boolean
  installVars?: Record<string, string>
  missingDeps: string[]
  variant?: PluginSource
  persistInstallVars: () => void
  runInstall: () => void
}

// While a print runs the primary stores the chosen version in the printer's queue; a queued entry is
// cancelled by the same button.
export function usePanelPrimary(input: PanelPrimaryInput) {
  const { storeOps, pluginId, printerId, printActive, installVars, missingDeps, variant, persistInstallVars, runInstall } = input
  const installQueued = storeOps?.isQueued(pluginId) ?? false
  function handlePrimary() {
    if (installQueued) return storeOps?.cancelQueued(pluginId)
    if (!printActive || !printerId || !storeOps) return runInstall()
    storeOps.queueInstall({ printerId, pluginId, vars: installVars, depIds: missingDeps, sourceUrl: variant?.registryUrl, channel: variant?.channel }, persistInstallVars)
  }

  return { installQueued, handlePrimary }
}
