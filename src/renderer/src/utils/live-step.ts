// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PhaseStep } from '../../../main/daemon-client/feeds/install-progress'
import type { LiveStep } from '../../../main/store/live-steps'
import type { TFunction } from '../i18n'

// The phases a printer reports, by the id it gives them; each has an "install.phase.<id>" text. A phase
// missing here is one a newer printer added, and it shows under the printer's own name until it is added.
export const KNOWN_PHASE_IDS: ReadonlySet<string> = new Set([
  'extract', 'modes', 'dirs', 'symlinks', 'patches', 'ownership', 'start', 'verify',
  'adopt', 'apply', 'finalize', 'kmodules', 'kmodule-load', 'python', 'relinquish', 'restart', 'retire',
  'rollback', 'services', 'setup', 'site_packages', 'stranded', 'templates', 'auto-recovery', 'safety-net',
  'reboot-replaces-restart', 'after-reboot',
])

// The printer reports two different steps under the id "restart": the services restart after an install,
// and a staged update putting the installed version back up. Only the label tells them apart.
const UPDATE_RESTART_LABEL = 'Restart the installed version'
export const UPDATE_RESTART_TEXT_ID = 'restart-installed'

function phaseTextId(phaseId: string, printerLabel: string): string {
  return phaseId === 'restart' && printerLabel === UPDATE_RESTART_LABEL ? UPDATE_RESTART_TEXT_ID : phaseId
}

// A phase this app does not know and that the printer sent without a label still needs a name.
export function phaseName(t: TFunction, phaseId: string, printerLabel: string): string {
  return KNOWN_PHASE_IDS.has(phaseId) ? t(`install.phase.${phaseTextId(phaseId, printerLabel)}`) : printerLabel || phaseId
}

// A failed phase's output is the printer's own text and is shown as it came.
export function phaseStepText(t: TFunction, step: PhaseStep): string {
  const name = phaseName(t, step.phaseId, step.phaseLabel)
  if (step.ok) return name

  return step.output ? t('progress.phase_failed_output', { phase: name, output: step.output }) : t('progress.phase_failed', { phase: name })
}

export function liveStepText(t: TFunction, step: LiveStep): string {
  return step.kind === 'app' ? t(`progress.${step.key}`, step.values) : phaseStepText(t, step)
}
