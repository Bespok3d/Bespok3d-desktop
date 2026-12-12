// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Whether the printer's Bespok3d setup is still in place, asked of the adapter: which layer a firmware
// update wipes is the printer's own fact. The adapter's verify-enrolled step throws, with its own
// reason, when the setup is gone.
import type { AdapterDefaults } from '@bespok3d/contract/adapter-sdk'
import { openExistingAdapter } from '../adapters'
import { AdapterRun } from '../adapters/adapter-run'
import type { StepProgress } from '../adapters/adapter-run'
import { VERIFY_ENROLLED_STEP_ID } from '../adapters/step-ids'
import { loadPrinters } from '../printers'
import { holdsDaemonAccess } from '../printers/record'
import type { PrinterLogin } from '../printers/ssh-login'
import { isTimeoutError } from '../adapter-sandbox/timeouts'
import { isConnectionError } from '../ssh-connection-error'
import { opRunTarget } from './adapter-context'
import type { OpStep } from './op-runner'

// A repair only redeploys the daemon; it does NOT unlock the overlay or reboot (those are enroll-only
// steps). So on a printer whose write layer was reset by a firmware OTA, a repair would report success
// while nothing persists past the next reboot. The adapter's verify-enrolled step refuses in exactly
// that state, with its reason; the repair progress UI then surfaces the existing "Run full recovery"
// escalation, which is the operation this printer actually needs.
export function writeLayerStep(run: AdapterRun): OpStep {
  return {
    id: 'check-write-layer',
    label: 'Checking the write layer',
    detail: 'A firmware update resets the printer overlay; when that happens a daemon repair would not survive a reboot, so the printer needs full recovery instead',
    run: (progress) => runWriteLayerCheck(run, progress),
  }
}

// An adapter that serves no write-layer check has no write layer a firmware update can reset.
async function runWriteLayerCheck(run: AdapterRun, progress: StepProgress): Promise<void> {
  if (!run.hasStep(VERIFY_ENROLLED_STEP_ID)) return
  await run.runStep(VERIFY_ENROLLED_STEP_ID, progress)
}

function adapterDefaultLogin(defaults: AdapterDefaults): PrinterLogin {
  return { user: defaults.sshUser, password: defaults.sshPasswordHint, port: defaults.sshPort }
}

// A link that broke or a call that ran out of time is no answer about the setup; the adapter refusing
// the step is the answer "gone".
function couldNotAsk(verifyError: unknown): boolean {
  return isConnectionError(verifyError) || isTimeoutError(verifyError)
}

async function writeLayerAnswer(run: AdapterRun): Promise<boolean | null> {
  try {
    if (!run.hasStep(VERIFY_ENROLLED_STEP_ID)) return null
    await run.runStep(VERIFY_ENROLLED_STEP_ID)

    return true
  } catch (verifyError) {
    return couldNotAsk(verifyError) ? null : false
  } finally {
    run.close()
  }
}

// One-shot repair-vs-recover probe, run by the renderer at most once per recoverable episode (the
// .debug check never rides the status-ping ladder). Uses the adapter's default SSH credentials, so a
// printer that needs custom credentials returns null and defers to the op-time write-layer backstop.
// Any failure to ask returns null too, degrading to the Repair banner. true = intact (Repair), false =
// the overlay was reset by a firmware OTA (full Recover). It runs the copy already on this computer:
// a probe at app start must not wait on the adapter list.
//
// Answered to the caller, never written to the printer record: a printer can be reflashed while the
// app is closed, and a saved "the write layer is fine" was then read back at the next start as if it
// had just been measured, so Repair went on being offered on a printer only full recovery can
// rebuild. Every app start asks the printer again.
export async function checkWriteLayer(printerId: string): Promise<boolean | null> {
  const record = loadPrinters().find((candidate) => candidate.id === printerId)
  if (!record || !holdsDaemonAccess(record) || record.customSshCredentials) return null
  try {
    const adapter = await openExistingAdapter(record.adapter)
    const login = adapterDefaultLogin(adapter.metadata.defaults)

    return await writeLayerAnswer(await AdapterRun.open(adapter, opRunTarget(printerId, record.ip, login, record)))
  } catch {
    return null
  }
}
