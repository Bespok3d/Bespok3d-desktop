// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowserWindow } from 'electron'
import type { AdapterStepContext } from '@bespok3d/contract/adapter-sdk'
import { openUsersAdapter } from '../adapters'
import { AdapterRun } from '../adapters/adapter-run'
import type { AdapterRunTarget } from '../adapters/adapter-run'
import type { PrinterRecord } from '../printers'
import type { PrinterLogin } from '../printers/ssh-login'
import { clearCancelRequest } from './cancel-requests'
import { execOpSteps } from './op-runner'
import type { OpStep } from './op-runner'

// What an op hands the adapter: the same context enrolment builds, minus the one-time key material
// enrolment alone produces. A printer with no record (a reboot after removal) has no daemon secrets.
export function opRunTarget(printerId: string, ip: string, login: PrinterLogin, record?: PrinterRecord): AdapterRunTarget {
  return {
    ctx: { printerId, ip, daemonToken: record?.daemonToken, daemonCert: record?.daemonCert },
    login,
  }
}

// The last op's cancel is forgotten before the wait for the adapter and the printer, so a cancel pressed
// during that wait stops this op instead of being forgotten with it.
export async function openOpRun(adapterId: string, target: AdapterRunTarget): Promise<AdapterRun> {
  clearCancelRequest(target.ctx.printerId)

  return AdapterRun.open(await openUsersAdapter(adapterId), target)
}

// One of the adapter's own steps, as a step the op runner can drive: same id, label and detail.
export function adapterOpStep(run: AdapterRun, stepId: string, stepOnly: Partial<AdapterStepContext> = {}): OpStep {
  const { label, detail } = run.stepInfo(stepId)

  return {
    id: stepId,
    label,
    detail,
    run: async (progress) => { await run.runStep(stepId, progress, stepOnly) },
  }
}

export function adapterOpSteps(run: AdapterRun, stepIds: string[]): OpStep[] {
  return stepIds.map((stepId) => adapterOpStep(run, stepId))
}

// The run/close spine every adapter op shares. The caller loads its record before and merges the
// result with updatePrinter after (a field-level write, so a status ping that landed during the op is
// not clobbered).
export async function runAdapterOp(win: BrowserWindow, printerId: string, run: AdapterRun, steps: OpStep[]): Promise<void> {
  try {
    await execOpSteps(win, printerId, steps)
  } finally {
    run.close()
  }
}
