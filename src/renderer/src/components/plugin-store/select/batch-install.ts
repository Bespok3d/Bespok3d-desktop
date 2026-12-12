// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Plugin, PluginConfigField } from '../../../data/types'
import type { PluginVarsSave, ScopeChoice } from '../../../data/plugin-vars'
import type { TFunction } from '../../../i18n'
import { resolveMissingDeps } from '../../../data/deps'
import { assignPort, httpPortField, uiPorts } from '../../../data/ports'
import { initialConfigValues } from '../config/config-form'
import { askableSettings } from '../config/values'
import { pluginInstallVars } from '../update-all'
import { splitByBatchGate } from '../batch-gate'
import type { BatchMemberContext } from '../batch-gate'

// The inputs a batch (or collection) install needs: what a single install is judged against
// (BatchMemberContext: the catalog, the printer, whether it is printing, the resolved config values),
// plus the callbacks to persist vars (scope-aware, bound to that printer by App) + run the one-restart
// batch. Shared by the multi-select batch flow and the collection install-all flow.
export interface BatchInstallContext extends BatchMemberContext {
  onSaveVars?: (save: PluginVarsSave) => void
  // captured: the values the user changed in the config form, per plugin, for a caller that must
  // tell a given value from one left as shown.
  onInstallSelected?: (printerId: string, specs: PluginUpdateSpec[], captured?: CapturedPluginValues) => void
  scopeFor?: (field: PluginConfigField) => ScopeChoice
}

export type CapturedPluginValues = Record<string, Record<string, string>>

// Every config field of the plugins a batch capture collected values for, so the save can land
// each value in its chosen scope (the modal's explicit per-field choice, else the manifest hint).
export function capturedConfigFields(plugins: Plugin[]): PluginConfigField[] {
  return plugins.flatMap((plugin) => plugin.config ?? [])
}

// A plugin the user can add to a batch install: in the catalog, not already installed, and not merely
// deactivated (those are re-enabled, not installed). Config readiness is NOT a gate here; plugins that
// still need a value are captured on the batch config screen before the install runs.
export function batchInstallable(plugin: Plugin, installedIds: string[], deactivatedIds: string[]): boolean {
  return !installedIds.includes(plugin.id) && !deactivatedIds.includes(plugin.id)
}

export function installablePlugins(plugins: Plugin[], installedIds: string[], deactivatedIds: string[]): Plugin[] {
  return plugins.filter((plugin) => batchInstallable(plugin, installedIds, deactivatedIds))
}

// The members a batch really installs: the ones picked, and each one's dependencies the printer does
// not have yet, which ride along as members of their own so their settings are asked on the same
// screen instead of reaching the printer with none.
export function membersWithMissingDeps(catalogPlugins: Plugin[], pickedIds: string[], installedIds: string[]): Plugin[] {
  const depIds = pickedIds.flatMap((pickedId) => resolveMissingDeps(catalogPlugins, pickedId, installedIds))
  const memberIds = new Set([...depIds, ...pickedIds])

  return catalogPlugins.filter((plugin) => memberIds.has(plugin.id))
}

// Every selected plugin with a setting the user may set appears on the one capture screen, the way a
// single install shows its form: a required value is asked before it can fail on the printer, and a
// setting with a default is shown prefilled, so the user gets to know it.
export function pluginsWithSettings(selected: Plugin[]): Plugin[] {
  return selected.filter((plugin) => askableSettings(plugin.config).length > 0)
}

// The fields the capture screen shows for one plugin: the ones the flow chose for it (an update shows
// what is missing and what a newer version added), else every setting the user may set.
export function capturedFields(plugin: Plugin, shownFields?: Record<string, PluginConfigField[]>): PluginConfigField[] {
  return shownFields?.[plugin.id] ?? askableSettings(plugin.config)
}

// The capture screen's starting values: each plugin's shown fields, prefilled separately, with the
// values already known for that one plugin (an update knows what the printer runs) over the saved ones.
export function initialBatchValues(plugins: Plugin[], savedVars: Record<string, string>, knownValues: CapturedPluginValues = {}, shownFields?: Record<string, PluginConfigField[]>): CapturedPluginValues {
  return Object.fromEntries(plugins.map((plugin) => [plugin.id, initialConfigValues(capturedFields(plugin, shownFields), { ...savedVars, ...knownValues[plugin.id] })]))
}

// The captured values safe to save under their bare field key: a key two plugins share would make
// one plugin's value overwrite the other's, so only keys captured once are kept.
export function unambiguousCapturedValues(captured: CapturedPluginValues): Record<string, string> {
  const capturedEntries = Object.values(captured).flatMap((values) => Object.entries(values))
  const keyCounts = countBy(capturedEntries.map(([key]) => key))

  return Object.fromEntries(capturedEntries.filter(([key]) => keyCounts[key] === 1))
}

function countBy(keys: string[]): Record<string, number> {
  return keys.reduce((counts: Record<string, number>, key) => ({ ...counts, [key]: (counts[key] ?? 0) + 1 }), {})
}

// The captured values the user changed from what the screen started with, per plugin. A value left as
// shown is not one the user gave: a migration fills it from the retired plugin instead.
export function editedCapturedValues(captured: CapturedPluginValues, startValues: CapturedPluginValues): CapturedPluginValues {
  return Object.fromEntries(Object.entries(captured).map(([pluginId, values]) => [pluginId, changedValues(values, startValues[pluginId] ?? {})]))
}

function changedValues(values: Record<string, string>, startValues: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(values).filter(([key, value]) => value !== startValues[key]))
}

// The specs for the members that pass the same checks a single install passes, built with the values
// the batch will actually install with (saved plus anything just captured). Every batch path builds
// its specs here, so a plugin the panel would have refused cannot reach the printer by riding a
// collection or a multi-select instead. A refused member is left out and the rest install.
export function gatedInstallSpecs(t: TFunction, memberIds: string[], context: BatchMemberContext, captured: CapturedPluginValues = {}): PluginUpdateSpec[] {
  const members = context.catalogPlugins.filter((plugin) => memberIds.includes(plugin.id))
  const eligible = splitByBatchGate(t, members, { ...context, capturedVars: captured }).eligible

  return buildInstallSpecs(context.catalogPlugins, eligible.map((plugin) => plugin.id), context.installedIds, context.savedVars, captured)
}

// What each member would install with if the user changed nothing, by plugin id, so the capture
// screen starts from the values the batch really sends: each web UI on its own free port included.
// Every member takes its port here, before any is refused, so a port shown is never one the install
// hands to another member: a refused member only frees ports.
export function batchStartingValues(memberIds: string[], context: BatchMemberContext): CapturedPluginValues {
  const specs = buildInstallSpecs(context.catalogPlugins, memberIds, context.installedIds, context.savedVars)

  return Object.fromEntries(specs.map((spec) => [spec.pluginId, spec.vars ?? {}]))
}

// Where a capture screen for these members starts: the values each would install with, and every
// field as the screen shows it. A value still equal to the shown one is not one the user gave.
export interface CaptureStart {
  installValues: CapturedPluginValues
  shownValues: CapturedPluginValues
}

export function captureStart(members: Plugin[], context: BatchMemberContext): CaptureStart {
  const installValues = batchStartingValues(members.map((member) => member.id), context)

  return { installValues, shownValues: initialBatchValues(pluginsWithSettings(members), context.savedVars, installValues) }
}

// One batch spec per selected plugin: its config values (saved or captured) plus the deps a fresh
// install needs. The daemon's update_batch applies these with a single service restart.
export function buildInstallSpecs(
  plugins: Plugin[],
  selectedIds: string[],
  installedIds: string[],
  savedVars: Record<string, string>,
  captured: CapturedPluginValues = {},
): PluginUpdateSpec[] {
  const members = plugins.filter((plugin) => selectedIds.includes(plugin.id))
  const portsHeldByInstalledUis = Object.values(uiPorts(plugins, installedIds, savedVars))
  const built = members.reduce((state: BatchSpecs, plugin: Plugin) => {
    const vars = installVarsOnAFreePort(plugin, { ...savedVars, ...captured[plugin.id] }, state.portsTaken)
    const spec = { pluginId: plugin.id, vars, depIds: resolveMissingDeps(plugins, plugin.id, installedIds) }

    return { specs: [...state.specs, spec], portsTaken: [...state.portsTaken, ...specPort(plugin, vars)] }
  }, { specs: [], portsTaken: portsHeldByInstalledUis })

  return built.specs
}

interface BatchSpecs {
  specs: PluginUpdateSpec[]
  portsTaken: number[]
}

// A batch member's web port: the one it would install with while that port is free, otherwise the
// next free one. A single install is seeded the same way by the panel's form; a batch has no form,
// so it is done here, and no member ever lands on a port another web UI already holds.
function installVarsOnAFreePort(
  plugin: Plugin,
  savedVars: Record<string, string>,
  portsTaken: number[],
): Record<string, string> {
  const vars = pluginInstallVars(plugin, savedVars)
  const portField = httpPortField(plugin)
  if (!portField) return vars
  const wanted = Number(vars[portField.key])
  const port = Number.isFinite(wanted) && wanted > 0 && !portsTaken.includes(wanted) ? wanted : assignPort(portsTaken)

  return { ...vars, [portField.key]: String(port) }
}

function specPort(plugin: Plugin, vars: Record<string, string>): number[] {
  const portField = httpPortField(plugin)
  if (!portField) return []

  return [Number(vars[portField.key])]
}
