// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import type { Plugin } from '../../../data/types'
import type { ScopeChoice } from '../../../data/plugin-vars'
import { seedFieldScopes } from '../../../data/plugin-vars'
import { useI18n } from '../../../i18n/context'
import { gatedInstallSpecs, captureStart, membersWithMissingDeps, editedCapturedValues, pluginsWithSettings, capturedConfigFields, unambiguousCapturedValues } from './batch-install'
import type { BatchInstallContext, CaptureStart, CapturedPluginValues } from './batch-install'
import { installedUiPortHolders } from './batch-ports'
import type { PortHolder } from './batch-ports'

export interface CollectionInstall {
  // The missing members with settings, so BatchConfigModal should show. Null when no capture is
  // pending.
  configPlugins: Plugin[] | null
  // What each of those members would install with, its starting values.
  configStartValues: CapturedPluginValues
  // The web ports installed UIs hold, which that screen refuses for a member.
  configPortHolders: PortHolder[]
  // The capture screen's per-field scope choices, hint-seeded when the capture opens and persisted
  // only at confirm (a cancelled capture saves nothing, values and scopes alike).
  configScopes: Record<string, ScopeChoice>
  setConfigScope: (fieldKey: string, choice: ScopeChoice) => void
  installMembers: (missing: Plugin[]) => void
  cancelConfig: () => void
  confirmConfig: (captured: CapturedPluginValues) => void
}

// "Install all" for a collection: install the not-yet-installed members in ONE batch (the daemon's
// update_batch => a single service restart, which is the multi-restart display-brick safety for free).
// It reuses the exact batch-install builders; a member with settings has them shown
// first via the shared BatchConfigModal, identical to the multi-select batch flow. The collection is
// never an installed entity here - only its members are installed.
export function useCollectionInstall(deps: BatchInstallContext): CollectionInstall {
  const [pendingMembers, setPendingMembers] = useState<Plugin[] | null>(null)
  const [configScopes, setConfigScopes] = useState<Record<string, ScopeChoice>>({})
  const [configStart, setConfigStart] = useState<CaptureStart>({ installValues: {}, shownValues: {} })
  const { t } = useI18n()

  function runInstall(members: Plugin[], captured: CapturedPluginValues = {}) {
    if (!deps.printerId || !deps.onInstallSelected) return
    const specs = gatedInstallSpecs(t, members.map((member) => member.id), deps, captured)
    if (specs.length === 0) return

    deps.onInstallSelected(deps.printerId, specs, editedCapturedValues(captured, configStart.shownValues))
  }

  function installMembers(missing: Plugin[]) {
    const members = membersWithMissingDeps(deps.catalogPlugins, missing.map((member) => member.id), deps.installedIds)
    const withSettings = pluginsWithSettings(members)
    if (withSettings.length === 0) {
      runInstall(members)

      return
    }
    setConfigScopes(seedFieldScopes(capturedConfigFields(withSettings), deps.scopeFor))
    setConfigStart(captureStart(members, deps))
    setPendingMembers(members)
  }

  function confirmConfig(captured: CapturedPluginValues) {
    const withSettings = pendingMembers ? pluginsWithSettings(pendingMembers) : []
    const uniqueValues = unambiguousCapturedValues(captured)
    deps.onSaveVars?.({ values: uniqueValues, fields: capturedConfigFields(withSettings).filter((field) => field.key in uniqueValues), scopeChoices: configScopes })
    if (pendingMembers) runInstall(pendingMembers, captured)
    setPendingMembers(null)
  }

  return {
    configPlugins: pendingMembers ? pluginsWithSettings(pendingMembers) : null,
    configStartValues: configStart.installValues,
    configPortHolders: installedUiPortHolders(deps),
    configScopes,
    setConfigScope: (fieldKey, choice) => setConfigScopes((current) => ({ ...current, [fieldKey]: choice })),
    installMembers,
    cancelConfig: () => setPendingMembers(null),
    confirmConfig,
  }
}
