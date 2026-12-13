// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Plugin, PluginConfigField } from '../../data/types'
import type { PluginMigration, UpdateAllPlan } from '../plugin-store/migrations'
import { planSpecs } from '../plugin-store/migrations'
import type { SettingsToCarry } from '../plugin-store/leaving-settings'
import { configComplete, newOptionalSettings, settingLocked, unseenSettings } from '../plugin-store/config/values'
import type { CapturedPluginValues } from '../plugin-store/select/batch-install'
import { varsToSend } from '../../../../main/store/vars-to-send'
import { settingAsText } from '../../../../main/store/setting-as-text'

type PluginValues = Record<string, string>

// The values each plugin of an update batch goes to the printer with, by plugin id.
export type KnownPluginValues = Record<string, PluginValues>

// What the printer answered for each plugin it was asked about, by plugin id.
export type PrinterPluginValues = Record<string, PluginValues>

// What the printer said it holds for each plugin, by plugin id: only the plugins whose printer
// answered with its saved values (not an older daemon with no answer, not one that would not answer).
export type HeldPluginValues = Record<string, PluginValues>

// The settings the values step shows for each plugin of the batch, by plugin id.
export type ShownSettings = Record<string, PluginConfigField[]>

// The printer's answer as it came: its saved values, null from an older daemon with no answer for
// this, or 'unreadable' when it would not answer.
export type PrinterAnswer = Record<string, string> | null | 'unreadable'

// The printer's answers, by plugin id.
export type PrinterAnswers = Record<string, PrinterAnswer>

function asPrinterVars(answer: PrinterAnswer): PluginValues {
  return answer === null || answer === 'unreadable' ? {} : answer
}

// What the batch reads each answer as: a printer that gave no values holds none.
export function printerValuesOf(answers: PrinterAnswers): PrinterPluginValues {
  return Object.fromEntries(Object.entries(answers).map(([pluginId, answer]) => [pluginId, asPrinterVars(answer)]))
}

function isHeldValues(entry: [string, PrinterAnswer]): entry is [string, PluginValues] {
  return entry[1] !== null && entry[1] !== 'unreadable'
}

export function heldValuesOf(answers: PrinterAnswers): HeldPluginValues {
  return Object.fromEntries(Object.entries(answers).filter(isHeldValues))
}

function lacksRequiredValue(plugin: Plugin, values: PluginValues): boolean {
  return !configComplete(plugin.config ?? [], values)
}

function hasNoSourcePick(spec: PluginUpdateSpec): boolean {
  return !spec.sourceUrl && !spec.channel
}

// The same variant main sends for this spec (catalogVariantOrNone): with no source and no channel it
// is the plugin's winner, whose settings the plugin itself carries.
function configOfSpec(plugin: Plugin, spec: PluginUpdateSpec): PluginConfigField[] | undefined {
  if (hasNoSourcePick(spec)) return plugin.config
  const picked = plugin.sources.find((source) => (!spec.sourceUrl || source.registryUrl === spec.sourceUrl) && (!spec.channel || source.channel === spec.channel))

  return picked ? picked.config : plugin.config
}

function lastSpecOf(specs: PluginUpdateSpec[], pluginId: string): PluginUpdateSpec | undefined {
  return specs.filter((spec) => spec.pluginId === pluginId).at(-1)
}

// Each batch plugin once, with the settings of the build the batch installs.
export function batchPlugins(specs: PluginUpdateSpec[], catalogPlugins: Plugin[]): Plugin[] {
  return catalogPlugins.flatMap((plugin) => {
    const spec = lastSpecOf(specs, plugin.id)

    return spec ? [{ ...plugin, config: configOfSpec(plugin, spec) }] : []
  })
}

function hasSettings(plugin: Plugin): boolean {
  return unseenSettings(plugin.config, false).length > 0
}

// Only these need the printer's answer: one with settings, to learn which of them it has never held,
// and one whose required values the batch itself does not carry.
export function pluginsToAskThePrinter(specs: PluginUpdateSpec[], plugins: Plugin[]): string[] {
  return plugins.filter((plugin) => hasSettings(plugin) || lacksRequiredValue(plugin, lastSpecOf(specs, plugin.id)?.vars ?? {})).map((plugin) => plugin.id)
}

// The defaults main sends with the build the batch installs (declaredDefaults): a required setting's
// default counts too, so a setting that comes with one is not asked for. The fields already carry the
// variable's default over the config entry's, as main sends them. The printer's name reaches only the
// plugin's own build (pluginsWithPrinterName), so a build picked from another source that starts from
// it is still asked for, where main would send the name.
function configDefaults(plugin: Plugin): PluginValues {
  const fieldsWithDefault = (plugin.config ?? []).filter((field) => field.default !== undefined)

  return Object.fromEntries(fieldsWithDefault.map((field) => [field.key, settingAsText(field.default)]))
}

// The values the batch carries for each plugin, filled the way main fills a spec (withPrinterVars)
// but without defaults: the values step starts each field from these, and a field none of them sets
// starts from its own default or the printer's name. A plugin the printer was not asked about is read
// as holding nothing, so its own values stand.
export function knownPluginValues(specs: PluginUpdateSpec[], plugins: Plugin[], printerValues: PrinterPluginValues): KnownPluginValues {
  return Object.fromEntries(plugins.map((plugin) => [
    plugin.id,
    varsToSend(lastSpecOf(specs, plugin.id)?.vars, printerValues[plugin.id] ?? {}, {}),
  ]))
}

// What main sends for each plugin of the batch, defaults included: only a required setting these leave
// blank makes the printer refuse the install.
export function sentPluginValues(specs: PluginUpdateSpec[], plugins: Plugin[], printerValues: PrinterPluginValues): KnownPluginValues {
  return Object.fromEntries(plugins.map((plugin) => [
    plugin.id,
    varsToSend(lastSpecOf(specs, plugin.id)?.vars, printerValues[plugin.id] ?? {}, configDefaults(plugin)),
  ]))
}

// What the user is shown for one plugin: every required setting when one has no value, which the
// printer would refuse, and every setting the printer has never held, which a newer version added. A
// locked setting the printer holds stays out: it can no longer be changed.
function settingsToShow(plugin: Plugin, sent: PluginValues, heldValues: PluginValues | undefined): PluginConfigField[] {
  const lacksRequired = lacksRequiredValue(plugin, sent)
  const newKeys = unseenSettings(plugin.config, true, heldValues).map((field) => field.key)
  const askable = (plugin.config ?? []).filter((field) => !settingLocked(field, true, heldValues))

  return askable.filter((field) => (lacksRequired && field.required) || newKeys.includes(field.key))
}

// Only the batch plugins with something to show appear in the values step.
export function shownSettings(plugins: Plugin[], sent: KnownPluginValues, heldValues: HeldPluginValues): ShownSettings {
  const shown = plugins.map((plugin) => [plugin.id, settingsToShow(plugin, sent[plugin.id] ?? {}, heldValues[plugin.id])] as const)

  return Object.fromEntries(shown.filter(([, fields]) => fields.length > 0))
}

// The settings each plugin's new version added that the user may leave as they come, by plugin id:
// the "good news" its values step names. Only plugins whose printer said what it holds are counted.
export function newOptionalByPlugin(plugins: Plugin[], heldValues: HeldPluginValues): ShownSettings {
  const added = plugins.map((plugin) => [plugin.id, newOptionalSettings(unseenSettings(plugin.config, true, heldValues[plugin.id]))] as const)

  return Object.fromEntries(added.filter(([, fields]) => fields.length > 0))
}

function specWithCapturedValues(spec: PluginUpdateSpec, captured: CapturedPluginValues): PluginUpdateSpec {
  const capturedValues = captured[spec.pluginId]

  return capturedValues ? { ...spec, vars: { ...spec.vars, ...capturedValues } } : spec
}

// For a plugin whose printer would not answer, only the values the user changed go out: main reads the
// printer again as the batch runs, and a value the step only showed must not replace one saved there.
export function capturedToSend(captured: CapturedPluginValues, edited: CapturedPluginValues, answers: PrinterAnswers): CapturedPluginValues {
  return Object.fromEntries(Object.entries(captured).map(([pluginId, values]) => [pluginId, answers[pluginId] === 'unreadable' ? (edited[pluginId] ?? {}) : values]))
}

// A value the user changed is theirs: the switch must not replace it with the leaving plugin's when it
// reads that plugin again as it runs (the read before the step may have failed). A value left as shown
// is still carried, so the leaving plugin's value wins over a default the screen started with.
function carryWithoutEdited(carry: SettingsToCarry | undefined, edited: CapturedPluginValues): SettingsToCarry | undefined {
  if (!carry) return carry

  return Object.fromEntries(Object.entries(carry).map(([pluginId, settingNames]) => [pluginId, settingNames.filter((name) => !(name in (edited[pluginId] ?? {})))]))
}

export function planWithCapturedValues(plan: UpdateAllPlan, captured: CapturedPluginValues, edited: CapturedPluginValues): UpdateAllPlan {
  return {
    updates: plan.updates.map((spec) => specWithCapturedValues(spec, captured)),
    migrations: plan.migrations.map((migration) => ({
      ...migration,
      arrivingSpecs: migration.arrivingSpecs.map((spec) => specWithCapturedValues(spec, captured)),
      settingsToCarry: carryWithoutEdited(migration.settingsToCarry, edited),
    })),
  }
}

// A dependency comes from the channel of the plugin that needs it, as main picks it (dependencyOrigin).
function dependencySpecsOfOne(spec: PluginUpdateSpec): PluginUpdateSpec[] {
  return (spec.depIds ?? []).map((depId) => (spec.channel ? { pluginId: depId, channel: spec.channel } : { pluginId: depId }))
}

function isFirstOfItsPlugin(spec: PluginUpdateSpec, index: number, specs: PluginUpdateSpec[]): boolean {
  return specs.findIndex((other) => other.pluginId === spec.pluginId) === index
}

function dependencySpecsOf(specs: PluginUpdateSpec[], claimedIds: Set<string>): PluginUpdateSpec[] {
  return specs.flatMap(dependencySpecsOfOne).filter(isFirstOfItsPlugin).filter((spec) => !claimedIds.has(spec.pluginId))
}

function withDependencySpecs(specs: PluginUpdateSpec[], claimedIds: Set<string>): PluginUpdateSpec[] {
  return [...dependencySpecsOf(specs, claimedIds), ...specs]
}

interface MigrationsSoFar {
  claimedIds: Set<string>
  migrations: PluginMigration[]
}

function withClaimed(claimedIds: Set<string>, specs: PluginUpdateSpec[]): Set<string> {
  return new Set([...claimedIds, ...specs.map((spec) => spec.pluginId)])
}

function migrationDependencies(coming: boolean) {
  return function addMigrationDependencies(soFar: MigrationsSoFar, migration: PluginMigration): MigrationsSoFar {
    if (migration.comingOffThePrinter !== coming) return { ...soFar, migrations: [...soFar.migrations, migration] }
    const arrivingSpecs = withDependencySpecs(migration.arrivingSpecs, soFar.claimedIds)

    return { claimedIds: withClaimed(soFar.claimedIds, arrivingSpecs), migrations: [...soFar.migrations, { ...migration, arrivingSpecs }] }
  }
}

// A dependency the printer lacks goes out as a spec of its own, first in its group, so the values
// step shows its settings and main sends it with the values given there. Left in depIds only, main
// installs it with no values and the printer refuses a required one. Each goes out once in the plan,
// in the first batch that runs: the plugins replacing a retired one install before the updates go.
export function planWithDependencySpecs(plan: UpdateAllPlan): UpdateAllPlan {
  const planIds = new Set(planSpecs(plan).map((spec) => spec.pluginId))
  const retiring = plan.migrations.reduce(migrationDependencies(true), { claimedIds: planIds, migrations: [] })
  const updates = withDependencySpecs(plan.updates, retiring.claimedIds)
  const inPlace = retiring.migrations.reduce(migrationDependencies(false), { claimedIds: withClaimed(retiring.claimedIds, updates), migrations: [] })

  return { updates, migrations: inPlace.migrations }
}
