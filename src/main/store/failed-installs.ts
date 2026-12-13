// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// What the app keeps about a plugin that did NOT install. Installing several plugins at once is the
// same thing as installing them one by one, so an attempt that failed leaves the same trace either
// way: the phases the printer got through, or the refusal that stopped the package from ever leaving
// this computer. The trace is kept until that plugin installs, so it outlives the modal that showed it.
import type { InstallLog, InstallLogPhase, PluginRecoveryResult } from '@bespok3d/contract'
import { codedRefusal } from '@bespok3d/contract'
import type { PrinterRecord } from '../printers'
import { PACKAGE_REFUSED_PREFIX, PLACEMENT_REFUSED_PREFIX, textAfterMarker } from './package-refused'
import { missingSettings } from './missing-setting'
import { dependencyFailedMessage } from './dependency-failed'
import { appRefusalText } from './app-refusals'
import { errorMessage } from '../error-message'

const REFUSAL_MARKERS = [PACKAGE_REFUSED_PREFIX, PLACEMENT_REFUSED_PREFIX]

// The sentence to show the user for a package that was not sent. A refusal is already written for a
// human at the point it is thrown; the prefix in front of it is only there so the renderer can tell a
// refusal from a daemon failure, and it has no business in anything the user reads.
export function refusalSentence(error: unknown): string {
  const message = errorMessage(error)
  const settings = missingSettings(message)
  if (settings) return `Needs a value for: ${settings.join(', ')}`

  return REFUSAL_MARKERS.map((marker) => textAfterMarker(marker, message)).find((sentence) => sentence !== null) ?? message
}

// One plugin the app would not send, said in the same words the printer uses for a plugin it could not
// install, so a plugin refused on its own and the same plugin refused inside a batch are one shape.
export function refusedAttempt(pluginId: string, reason: string): PluginRecoveryResult {
  return { pluginId, ok: false, skipped: true, reason, log: [] }
}

// A plugin that was only waiting on another plugin did not install for its own sake: it never got its
// turn. Worded apart from a refusal on purpose, so the user can tell which plugin is the actual problem.
export function waitingOnDependencyReason(dependencyId: string | undefined): string {
  if (!dependencyId) return appRefusalText('dependency_unnamed', {})

  return codedRefusal('dependency_not_installed', { plugin: dependencyId }, `not installed because "${dependencyId}", which it needs, was not installed either`)
}

// Thrown instead of the dependency's own error so the plugin that was waiting keeps "it never got its
// turn" while the dependency keeps the reason it was refused for. The message names the dependency in
// front of its own reason, because only the message crosses to the window: without the name, the window
// would blame the plugin the user picked and look the dependency's settings up in that plugin's config.
export class DependencyDidNotInstall extends Error {
  readonly dependencyId: string

  // The refusal is the dependency's failure in words the user reads; the cause is the error as it came,
  // kept so the kind of failure reported is the printer's own answer.
  constructor(dependencyId: string, refusal: unknown, cause: unknown = refusal) {
    super(dependencyFailedMessage(dependencyId, errorMessage(refusal)), { cause })
    this.dependencyId = dependencyId
  }
}

// The error that actually stopped the install: for a plugin that only waited on a dependency, the
// dependency's own error, so the kind of failure reported is what went wrong and not the waiting.
export function ownFailure(error: unknown): unknown {
  return error instanceof DependencyDidNotInstall ? error.cause : error
}

// Why THIS plugin did not install: the dependency it was waiting on, or its own refusal.
export function whyItDidNotInstall(failure: unknown): string {
  return failure instanceof DependencyDidNotInstall ? waitingOnDependencyReason(failure.dependencyId) : refusalSentence(failure)
}

// A package that never reached the printer has no phases to show, so the refusal itself becomes the
// one phase of the attempt: same shape as any install log, so whatever displays install logs displays
// this one too.
function refusalPhases(reason: string): InstallLogPhase[] {
  return [{ id: 'verify', label: 'Package check', ok: false, items: [{ label: 'Refused', ok: false, output: reason }] }]
}

function failedInstallLog(failure: PluginRecoveryResult, attemptedAt: number): InstallLog {
  return {
    pluginId: failure.pluginId,
    timestamp: attemptedAt,
    ok: false,
    phases: failure.log.length > 0 ? failure.log : refusalPhases(failure.reason),
  }
}

// The failed attempts the printer record carries after an operation: one per plugin that did not
// install, plus the earlier ones for plugins whose failure is still true. Only a plugin that installed
// HERE has nothing left to explain; the plugins already on the printer are not that, because a plugin
// whose UPDATE was just refused is installed and must still be able to say why the update did not land.
export function failedLogsAfter(
  record: PrinterRecord,
  failures: readonly PluginRecoveryResult[],
  justInstalledIds: readonly string[],
  attemptedAt: number,
): Record<string, InstallLog> {
  const earlier = Object.entries(record.failedInstallLogs ?? {}).filter(([pluginId]) => !justInstalledIds.includes(pluginId))
  const now = failures.map((failure) => [failure.pluginId, failedInstallLog(failure, attemptedAt)] as const)

  return { ...Object.fromEntries(earlier), ...Object.fromEntries(now) }
}
