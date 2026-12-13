// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import type { Plugin, PluginConfigField } from '../../../../data/types'
import type { PluginVarsSave, ScopeChoice } from '../../../../data/plugin-vars'
import { seedFieldScopes } from '../../../../data/plugin-vars'
import { initialConfigValues } from '../../config/config-form'
import { requiredSettings, settingLocked, unseenSettings, userGivenValues } from '../../config/values'
import { useAsyncResource } from '../../../common/hooks/useAsyncResource'
import type { PortClaimPlan } from '../../../../data/ports'
import { httpPortField, httpPortValue, uiPortFields, suggestedPort, portClaimPlan, portSwapNote, steppedDownPort } from '../../../../data/ports'
import { displacedRefusal, displacedMovesFailure } from '../../../../data/ports/displaced-refusal'

export function seedUiPort(
  plugin: Plugin,
  plugins: Plugin[],
  installed: boolean,
  installedIds: string[],
  savedVars: Record<string, string> | undefined,
): Record<string, string> {
  const base = initialConfigValues(plugin.config ?? [], savedVars)
  const portField = httpPortField(plugin)
  if (installed || !portField || savedVars?.[portField.key]) return base

  return { ...base, [portField.key]: String(suggestedPort(plugins, installedIds, savedVars ?? {}, plugin.id)) }
}

// Moves one displaced web UI on the printer. A refusal names that plugin, not the one whose Config
// tab asked for the port; any other failure passes through as it came.
async function reconfigureDisplaced(printerId: string, entry: PortClaimPlan['reconfigure'][number]) {
  try {
    await window.b3d.store.reconfigure(printerId, entry.plugin.id, entry.vars)

    return null
  } catch (failure: unknown) {
    const refusal = displacedRefusal(entry.plugin, failure)
    if (!refusal) throw failure

    return refusal
  }
}

// Every displaced UI is moved, and every refusal among them is reported, not just the first.
async function reconfigureAllDisplaced(printerId: string, plan: PortClaimPlan) {
  const moves = await Promise.allSettled(plan.reconfigure.map((entry) => reconfigureDisplaced(printerId, entry)))
  const failure = displacedMovesFailure(moves)
  if (failure !== null) throw failure
}

export function uiPortControls(input: {
  plugin: Plugin; plugins: Plugin[]; installedIds: string[]
  savedVars?: Record<string, string>; printerId?: string
  onSaveVars?: (save: PluginVarsSave) => void
}) {
  const { plugin, plugins, installedIds, savedVars, printerId, onSaveVars } = input
  function swapNote(claimedPort: number) {
    return portSwapNote(plugins, installedIds, savedVars ?? {}, plugin.id, claimedPort)
  }
  function ownSteppedDownPort() {
    return steppedDownPort(plugins, installedIds, savedVars ?? {}, plugin.id)
  }
  // A port plan lands in two places: the saved vars every form reads from, and the printer, which
  // rebuilds each moved UI on its new port. Offline, the saved half still lands.
  async function applyPortPlan(plan: PortClaimPlan) {
    onSaveVars?.({ values: plan.savedPatch, fields: uiPortFields(plugins) })
    if (!printerId) return
    await reconfigureAllDisplaced(printerId, plan)
  }
  // Taking a port another UI holds moves that UI, on the printer and in the saved vars, before the
  // claimant's own install or Update goes out.
  async function claimPort(claimedPort: number) {
    const plan = portClaimPlan(plugins, installedIds, savedVars ?? {}, plugin.id, claimedPort)
    if (plan.displaced.length === 0) return

    await applyPortPlan(plan)
  }

  // The install form's own port, claimed from the values it is about to send.
  async function claimFormPort(values: Record<string, string>) {
    const claimed = httpPortValue(plugin.config ?? [], values)
    if (claimed !== null) await claimPort(claimed)
  }

  return { portClaim: { swapNote, steppedDownPort: ownSteppedDownPort, claim: claimPort }, claimFormPort }
}

// What the printer holds for an installed plugin, the only record that says which settings it was
// already given (this computer may never have installed it). The values are undefined while unknown;
// `asking` is true while an installed plugin's answer is still on its way, and `unanswered` once the
// printer has failed to say (it would not answer, or its daemon is too old to).
function usePrinterHeldValues(printerId: string | undefined, pluginId: string, installed: boolean) {
  const held = useAsyncResource(
    () => (installed && printerId ? window.b3d.store.pluginConfig(printerId, pluginId) : Promise.resolve(null)),
    [printerId, pluginId, installed],
  )
  const unanswered = installed && !!printerId && !held.loading && held.value == null

  return { heldValues: held.value ?? undefined, asking: installed && held.loading, unanswered, reload: held.reload }
}

// With no word from the printer on what it holds, any required setting may be one it lacks and would
// refuse the Update for, so every required one is asked rather than guessed, bar a locked one.
function settingsNotYetShown(plugin: Plugin, installed: boolean, printerHeld: ReturnType<typeof usePrinterHeldValues>) {
  if (printerHeld.unanswered) return requiredSettings(plugin.config).filter((field) => !settingLocked(field, installed, undefined))

  return unseenSettings(plugin.config, installed, printerHeld.heldValues)
}

// The Config tab's state, bundled for the panel: the install-form values, the per-field scope
// choices (seeded from the derived scope, flipped by the scope control), the port controls, and
// the two scope-aware persistence moments (an applied reconfigure, a completed install).
export function usePanelConfigState(input: {
  plugin: Plugin; plugins: Plugin[]; installed: boolean; installedIds: string[]
  savedVars: Record<string, string> | undefined; printerId?: string
  scopeFor?: (field: PluginConfigField) => ScopeChoice
  onSaveVars?: (save: PluginVarsSave) => void
}) {
  const { plugin, plugins, installed, installedIds, savedVars, printerId, scopeFor, onSaveVars } = input
  const [seedVars] = useState(() => seedUiPort(plugin, plugins, installed, installedIds, savedVars))
  const [multiVars, setMultiVars] = useState(seedVars)
  const [multiScopes, setMultiScopes] = useState(() => seedFieldScopes(plugin.config ?? [], scopeFor))
  const { portClaim, claimFormPort } = uiPortControls({ plugin, plugins, installedIds, savedVars, printerId, onSaveVars })
  // A flip is a direct action on the preference store, not draft state: it persists the field's
  // shown value under the chosen scope immediately (a value-less flip can never reach Apply, and
  // panel state evaporates on unmount). It never talks to the printer; reconfigure stays the sender.
  function setFieldScope(fieldKey: string, choice: ScopeChoice, shownValue: string) {
    setMultiScopes((current) => ({ ...current, [fieldKey]: choice }))
    const flippedField = (plugin.config ?? []).find((field) => field.key === fieldKey)
    if (flippedField) onSaveVars?.({ values: { [fieldKey]: shownValue }, fields: [flippedField], scopeChoices: { [fieldKey]: choice } })
  }
  const printerHeld = usePrinterHeldValues(printerId, plugin.id, installed)
  // Saved after an Apply or a finished install: the printer now holds these values, so it is asked again.
  function saveConfigVars(values: Record<string, string>) {
    onSaveVars?.({ values, fields: plugin.config ?? [], scopeChoices: multiScopes })
    printerHeld.reload()
  }
  // The settings the user has not been shown yet; on an installed plugin, the ones its new version added.
  const notYetShown = settingsNotYetShown(plugin, installed, printerHeld)
  const newSettings = installed ? notYetShown : []
  const sendVars = installed ? userGivenValues(multiVars, seedVars, savedVars, newSettings.map((field) => field.key)) : multiVars
  function persistInstallVars() {
    if (plugin.config) saveConfigVars(sendVars)
  }

  return { multiVars, sendVars, setMultiVars, multiScopes, setFieldScope, portClaim, claimFormPort, saveConfigVars, persistInstallVars, unseenSettings: notYetShown, newSettings, heldValuesPending: printerHeld.asking && (plugin.config ?? []).length > 0 }
}
