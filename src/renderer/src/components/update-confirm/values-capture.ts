// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useRef, useState } from 'react'
import type { PluginConfigResult } from '@bespok3d/contract'
import type { Plugin } from '../../data/types'
import type { PluginMigration, UpdateAllPlan } from '../plugin-store/migrations'
import { planSpecs } from '../plugin-store/migrations'
import type { PendingUpdate } from '../batch-ops/pending-update'
import { withLeavingPluginSettings } from '../batch-ops/migrate-op'
import type { CapturedPluginValues } from '../plugin-store/select/batch-install'
import { editedCapturedValues, initialBatchValues } from '../plugin-store/select/batch-install'
import type { PrinterVars } from '../../../../main/store/vars-to-send'
import { batchPlugins, knownPluginValues, newOptionalByPlugin, shownSettings, pluginsToAskThePrinter, planWithCapturedValues, planWithDependencySpecs } from './missing-values'
import type { HeldPluginConfigs, KnownPluginValues, PrinterPluginValues, ShownSettings } from './missing-values'

// An Update all the user confirmed, held while they give the values some of its plugins still need
// and see the settings a newer version added.
export interface ValuesCapture {
  pending: PendingUpdate
  plan: UpdateAllPlan
  plugins: Plugin[]
  known: KnownPluginValues
  shown: ShownSettings
  // The shown settings a new version added that may stay as they come, named as good news.
  newOptional: ShownSettings
}

// The printer's answer as it came: its saved values and the settings the installed version declares,
// null from an older daemon with no answer for this, or 'unreadable' when it would not answer.
type PrinterAnswer = PluginConfigResult | null | 'unreadable'

function printerAnswerOf(printerId: string, pluginId: string): Promise<PrinterAnswer> {
  return window.b3d.store.pluginConfig(printerId, pluginId).catch((): PrinterAnswer => 'unreadable')
}

async function printerAnswersFor(printerId: string, pluginIds: string[]): Promise<Record<string, PrinterAnswer>> {
  const answers = await Promise.all(pluginIds.map((pluginId) => printerAnswerOf(printerId, pluginId)))

  return Object.fromEntries(pluginIds.map((pluginId, position) => [pluginId, answers[position]]))
}

// Read the way main reads it when the batch goes out: a printer that does not answer gets no
// defaults, so the user is asked for a required value instead of the printer refusing the plugin.
function asPrinterVars(answer: PrinterAnswer): PrinterVars {
  if (answer === 'unreadable') return answer

  return answer?.vars ?? {}
}

function isHeldConfig(entry: [string, PrinterAnswer]): entry is [string, PluginConfigResult] {
  return entry[1] !== null && entry[1] !== 'unreadable'
}

function heldConfigsOf(answers: Record<string, PrinterAnswer>): HeldPluginConfigs {
  return Object.fromEntries(Object.entries(answers).filter(isHeldConfig))
}

// The leaving plugin's values go in before the step, so a setting it hands over is not asked again.
// A read that fails leaves the migration as it was: the switch reads again when it runs and stops
// there if the printer still will not answer, which is the visible failure it always had.
function withCarriedSettings(printerId: string, migration: PluginMigration): Promise<PluginMigration> {
  return withLeavingPluginSettings(printerId, migration).catch(() => migration)
}

async function planWithCarriedSettings(printerId: string, plan: UpdateAllPlan): Promise<UpdateAllPlan> {
  const migrations = await Promise.all(plan.migrations.map((migration) => withCarriedSettings(printerId, migration)))

  return { ...plan, migrations }
}

export async function valuesCaptureFor(pending: PendingUpdate, offeredPlan: UpdateAllPlan, catalogPlugins: Plugin[]): Promise<ValuesCapture> {
  const plan = planWithDependencySpecs(await planWithCarriedSettings(pending.printerId, offeredPlan))
  const specs = planSpecs(plan)
  const plugins = batchPlugins(specs, catalogPlugins)
  const answers = await printerAnswersFor(pending.printerId, pluginsToAskThePrinter(specs, plugins))
  const printerValues: PrinterPluginValues = Object.fromEntries(Object.entries(answers).map(([pluginId, answer]) => [pluginId, asPrinterVars(answer)]))
  const known = knownPluginValues(specs, plugins, printerValues)
  const heldConfigs = heldConfigsOf(answers)
  const shown = shownSettings(plugins, known, heldConfigs)

  return { pending, plan, plugins: plugins.filter((plugin) => plugin.id in shown), known, shown, newOptional: newOptionalByPlugin(plugins, heldConfigs) }
}

// The step between "Update" and the batch: a plugin with a required setting nobody gave a value to is
// asked for it here, the way a single install asks on its form, instead of failing on the printer. A
// setting the new version added is shown here too, so the user sees it before it goes out.
export function useValuesCapture(pending: PendingUpdate | null, catalogPlugins: Plugin[], onConfirm: (plan: UpdateAllPlan) => void, onCancel: () => void) {
  const [capture, setCapture] = useState<ValuesCapture | null>(null)
  const checking = useRef<PendingUpdate | null>(null)
  const latestPending = useRef(pending)
  const latestOnConfirm = useRef(onConfirm)
  latestPending.current = pending
  latestOnConfirm.current = onConfirm

  function releaseCheck(confirmed: PendingUpdate) {
    if (checking.current === confirmed) checking.current = null
  }

  // The printer may take seconds to answer; a second click on the same batch meanwhile is not a second
  // batch, and an answer for a batch the user has since left is dropped.
  async function confirmPicked(confirmed: PendingUpdate, specs: PluginUpdateSpec[]) {
    if (checking.current === confirmed) return
    checking.current = confirmed
    const plan = { updates: specs, migrations: confirmed.plan.migrations }
    const found = await valuesCaptureFor(confirmed, plan, catalogPlugins).finally(() => releaseCheck(confirmed))
    if (latestPending.current !== confirmed) return
    if (found.plugins.length === 0) {
      latestOnConfirm.current(found.plan)

      return
    }
    setCapture(found)
  }

  function confirmCaptured(captured: CapturedPluginValues) {
    if (!capture) return
    setCapture(null)
    onConfirm(planWithCapturedValues(capture.plan, captured, editedCapturedValues(captured, initialBatchValues(capture.plugins, {}, capture.known, capture.shown))))
  }

  function cancelCapture() {
    setCapture(null)
    onCancel()
  }

  return { capture: capture?.pending === pending ? capture : null, confirmPicked, confirmCaptured, cancelCapture }
}
