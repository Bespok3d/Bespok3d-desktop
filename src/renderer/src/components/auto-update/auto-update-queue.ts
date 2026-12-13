// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Plugin, Printer, ReleaseChannel } from '../../data/types'
import type { CeilingResolver } from '../../data/channels'
import { installedOnPrinter, updateTargetBuild } from '../../data/channels/updates'
import { buildUpdateSpecs } from '../plugin-store/update-all'

export type PrintStatus = 'printing' | 'idle'

export interface AutoUpdateJob {
  printerId: string
  pluginId: string
  version: string
  spec: PluginUpdateSpec
}

export interface AutoUpdateQueueInputs {
  printers: Printer[]
  plugins: Plugin[]
  optedInIds: string[]
  ceilingFor: CeilingResolver
  disabledChannels: ReleaseChannel[]
  savedVarsFor: (printer: Printer) => Record<string, string>
  // A printer with no entry here has not reported yet, and is treated like a printer that is printing.
  printStates: Record<string, PrintStatus>
  attemptedKeys: ReadonlySet<string>
}

export function autoUpdateJobKey(job: Pick<AutoUpdateJob, 'printerId' | 'pluginId' | 'version'>): string {
  return `${job.printerId}:${job.pluginId}:${job.version}`
}

function isReadyForUpdates(printer: Printer, printStates: Record<string, PrintStatus>): boolean {
  return printer.status === 'managed' && printStates[printer.id] === 'idle'
}

function jobsForPrinter(printer: Printer, inputs: AutoUpdateQueueInputs): AutoUpdateJob[] {
  const installed = installedOnPrinter(printer, inputs.ceilingFor, inputs.disabledChannels)
  const specs = buildUpdateSpecs(inputs.plugins, printer.installedIds, installed, inputs.savedVarsFor(printer))

  return specs
    .filter((spec) => inputs.optedInIds.includes(spec.pluginId))
    .flatMap((spec) => {
      const plugin = inputs.plugins.find((candidate) => candidate.id === spec.pluginId)
      const version = plugin ? updateTargetBuild(plugin, installed)?.version : undefined

      return version ? [{ printerId: printer.id, pluginId: spec.pluginId, version, spec }] : []
    })
}

// The next update to run: an opted-in plugin with a newer build on its channel, on a managed printer
// that is known not to be printing. A plugin and version already tried is never picked twice, so a
// failing update is reported once and not retried in a loop.
export function nextAutoUpdate(inputs: AutoUpdateQueueInputs): AutoUpdateJob | null {
  if (inputs.optedInIds.length === 0) return null

  return inputs.printers
    .filter((printer) => isReadyForUpdates(printer, inputs.printStates))
    .flatMap((printer) => jobsForPrinter(printer, inputs))
    .find((job) => !inputs.attemptedKeys.has(autoUpdateJobKey(job))) ?? null
}
