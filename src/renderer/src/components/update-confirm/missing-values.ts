// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Plugin, PluginConfigField } from '../../data/types'
import type { UpdateAllPlan } from '../plugin-store/migrations'
import { configComplete, newOptionalSettings, unseenSettings } from '../plugin-store/config/values'
import type { CapturedPluginValues } from '../plugin-store/select/batch-install'
import { varsToSend } from '../../../../main/store/vars-to-send'
import type { PrinterVars } from '../../../../main/store/vars-to-send'

type PluginValues = Record<string, string>

// The values each plugin of an update batch goes to the printer with, by plugin id.
export type KnownPluginValues = Record<string, PluginValues>

// What the printer answered for each plugin it was asked about, by plugin id.
export type PrinterPluginValues = Record<string, PrinterVars>

// What the printer said it holds for each plugin, by plugin id: only the plugins whose printer
// answered with its saved values (not an older daemon with no answer, not one that would not answer).
export type HeldPluginValues = Record<string, PluginValues>

// The settings the values step shows for each plugin of the batch, by plugin id.
export type ShownSettings = Record<string, PluginConfigField[]>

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

// The batch fills each spec the way main does before it goes out (withPrinterVars). No default is
// counted: main drops a required setting's default by the manifest's requires list, which the catalog
// does not carry here, so a required field with only a default is asked for rather than guessed. A
// plugin the printer was not asked about is read as holding nothing, so its own values stand.
export function knownPluginValues(specs: PluginUpdateSpec[], plugins: Plugin[], printerValues: PrinterPluginValues): KnownPluginValues {
  return Object.fromEntries(plugins.map((plugin) => [
    plugin.id,
    varsToSend(lastSpecOf(specs, plugin.id)?.vars, printerValues[plugin.id] ?? {}, {}),
  ]))
}

// What the user is shown for one plugin: every required setting when one has no value, which the
// printer would refuse, and every setting the printer has never held, which a newer version added.
function settingsToShow(plugin: Plugin, known: PluginValues, heldValues: PluginValues | undefined): PluginConfigField[] {
  const lacksRequired = lacksRequiredValue(plugin, known)
  const newKeys = unseenSettings(plugin.config, true, heldValues).map((field) => field.key)

  return (plugin.config ?? []).filter((field) => (lacksRequired && field.required) || newKeys.includes(field.key))
}

// Only the batch plugins with something to show appear in the values step.
export function shownSettings(plugins: Plugin[], known: KnownPluginValues, heldValues: HeldPluginValues): ShownSettings {
  const shown = plugins.map((plugin) => [plugin.id, settingsToShow(plugin, known[plugin.id] ?? {}, heldValues[plugin.id])] as const)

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

export function planWithCapturedValues(plan: UpdateAllPlan, captured: CapturedPluginValues): UpdateAllPlan {
  return {
    updates: plan.updates.map((spec) => specWithCapturedValues(spec, captured)),
    migrations: plan.migrations.map((migration) => ({
      ...migration,
      arrivingSpecs: migration.arrivingSpecs.map((spec) => specWithCapturedValues(spec, captured)),
    })),
  }
}
