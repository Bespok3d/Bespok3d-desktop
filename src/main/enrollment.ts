// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { randomBytes } from 'crypto'
import { hostname } from 'os'
import type { BrowserWindow } from 'electron'
import type { AdapterStepContext } from '@bespok3d/contract/adapter-sdk'
import { openUsersAdapter } from './adapters'
import type { OpenedAdapter } from './adapters/adapter-package'
import { whileEnrolling } from './adapters/enrolling-adapters'
import { AdapterRun } from './adapters/adapter-run'
import type { AdapterRunTarget, RunContext, StepProgress } from './adapters/adapter-run'
import { connect } from './ssh'
import { listKeys } from './keys'
import { loadSettings, clientId } from './settings'
import { updatePrinter } from './printers'
import { keepingNewerInstalledDaemon } from './compat'
import { stepFractionCarry } from './step-progress'
import type { PrinterLogin } from './printers/ssh-login'
import { adapterOpStep } from './ops/adapter-context'
import type { OpStep } from './ops/op-runner'
import { cancelWasRequested, clearCancelRequest } from './ops/cancel-requests'
import { isConnectionError } from './ssh-connection-error'
import { reportEvent } from './analytics'
import { reportErrorEvent } from './analytics/errors'
import { errorMessage } from './error-message'

export interface CompletedStep {
  id: string
  label: string
  detail: string
}

export interface EnrollProgressEvent {
  printerId: string
  stepId: string
  stepLabel: string
  stepDetail: string
  status: 'running' | 'done' | 'failed' | 'cancelled'
  error?: string
  errorDetail?: string
  hint?: string
  // How far through the running step its own work has got, 0..1, when the step can measure that.
  stepFraction?: number
  stepIndex: number
  totalSteps: number
  completedSteps: CompletedStep[]
}

export interface SshCheckResult {
  ok: boolean
  error?: string
}

const MAX_RETRY_ATTEMPTS = 3
const RETRY_DELAY_MS = 2000

interface EnrollJob {
  win: BrowserWindow
  printerId: string
  run: AdapterRun
  steps: OpStep[]
}

type BaseEvent = Omit<EnrollProgressEvent, 'status' | 'error' | 'errorDetail' | 'completedSteps'>
type StepRunResult = { failed: boolean; cancelled?: boolean; completed: CompletedStep[] }

async function withConnectionRetry<Result>(attemptWork: (attempt: number) => Promise<Result>, attempt = 0): Promise<Result> {
  try {
    return await attemptWork(attempt)
  } catch (attemptError) {
    if (!isConnectionError(attemptError) || attempt + 1 >= MAX_RETRY_ATTEMPTS) throw attemptError
    await new Promise<void>((resolve) => setTimeout(resolve, RETRY_DELAY_MS * (attempt + 1)))

    return withConnectionRetry(attemptWork, attempt + 1)
  }
}

// A sandbox whose link to the printer broke is finished, so the step is tried again on a fresh one.
async function stepAttempt(step: OpStep, run: AdapterRun, progress: StepProgress, attempt: number): Promise<void> {
  if (attempt > 0) await run.reopen()
  await step.run(progress)
}

function emit(win: BrowserWindow, event: EnrollProgressEvent): void {
  win.webContents.send('printers:enroll:progress', event)
}

function makeBaseEvent(printerId: string, step: CompletedStep, stepIndex: number, totalSteps: number): BaseEvent {
  return { printerId, stepId: step.id, stepLabel: step.label, stepDetail: step.detail, stepIndex, totalSteps }
}

function progressFeed(win: BrowserWindow, base: BaseEvent, completedSoFar: CompletedStep[]): StepProgress {
  const carry = stepFractionCarry()

  return (hint, stepFraction) =>
    emit(win, { ...base, status: 'running', hint, stepFraction: carry(stepFraction), completedSteps: [...completedSoFar] })
}

function emitStepFailure(win: BrowserWindow, base: BaseEvent, completedSoFar: CompletedStep[], stepError: unknown): void {
  const stepMessage = errorMessage(stepError)
  emit(win, { ...base, status: 'failed', error: stepMessage, errorDetail: stepMessage, completedSteps: [...completedSoFar] })
  // A user left with a printer that did not enrol. The kind of failure and which step it broke on
  // go out: the message on screen names the printer and often the network it is on, and none of
  // that is ours. The step is the adapter's own id for it, cleaned by the reporter before sending.
  reportErrorEvent(stepError, 'enrollment', base.stepId)
}

async function runStep(job: EnrollJob, stepIndex: number, completedSoFar: CompletedStep[]): Promise<StepRunResult> {
  const step = job.steps[stepIndex]
  const base = makeBaseEvent(job.printerId, step, stepIndex, job.steps.length)
  emit(job.win, { ...base, status: 'running', completedSteps: [...completedSoFar] })
  const progress = progressFeed(job.win, base, completedSoFar)
  try {
    await withConnectionRetry((attempt) => stepAttempt(step, job.run, progress, attempt))
  } catch (stepError) {
    emitStepFailure(job.win, base, completedSoFar, stepError)

    return { failed: true, completed: completedSoFar }
  }
  const nowCompleted = [...completedSoFar, { id: step.id, label: step.label, detail: step.detail }]
  emit(job.win, { ...base, status: 'done', completedSteps: nowCompleted })

  return { failed: false, completed: nowCompleted }
}

async function runStepFromIndex(job: EnrollJob, stepIndex: number, completed: CompletedStep[]): Promise<StepRunResult> {
  if (stepIndex >= job.steps.length) return { failed: false, completed }
  if (cancelWasRequested(job.printerId)) {
    emit(job.win, { ...makeBaseEvent(job.printerId, job.steps[stepIndex], stepIndex, job.steps.length), status: 'cancelled', completedSteps: completed })

    return { failed: false, cancelled: true, completed }
  }
  const stepResult = await runStep(job, stepIndex, completed)
  if (stepResult.failed) return stepResult

  return runStepFromIndex(job, stepIndex + 1, stepResult.completed)
}

async function runEnrollSteps(job: EnrollJob, startIndex: number): Promise<StepRunResult> {
  try {
    return await runStepFromIndex(job, startIndex, [])
  } finally {
    clearCancelRequest(job.printerId)
    job.run.close()
  }
}

export async function checkSsh(
  ip: string,
  login: PrinterLogin
): Promise<SshCheckResult> {
  try {
    await echoOverSsh(ip, login)

    return { ok: true }
  } catch (sshError) {
    return { ok: false, error: errorMessage(sshError) }
  }
}

// The session closes even when the echo fails, so a failed check leaves no login open on the printer.
async function echoOverSsh(ip: string, login: PrinterLogin): Promise<void> {
  const session = await connect({ ...login, host: ip })
  try {
    await session.exec('echo ok')
  } finally {
    session.close()
  }
}

function markEnrolled(
  printerId: string,
  adapterId: string,
  completed: CompletedStep[],
  ctx: AdapterStepContext,
  login: PrinterLogin,
): void {
  // Merge the enrollment result onto the freshly read record (no-op if the printer was removed
  // mid-enroll): a status ping that landed during the multi-step enrollment touched other fields, so a
  // whole-record write captured before all the SSH awaits would clobber it.
  updatePrinter(printerId, (current) => {
    const originalEnrolledAt = current.enrollmentLog?.enrolledAt

    return {
      status: 'managed',
      daemonToken: ctx.daemonToken,
      daemonCert: ctx.daemonCert,
      accessIdentity: ctx.clientFingerprint || ctx.clientId,
      sshPort: current.customSshCredentials ? login.port : current.sshPort,
      sshAccess: current.customSshCredentials ? login.access : current.sshAccess,
      daemonUpdatedAt: originalEnrolledAt ? new Date().toISOString() : undefined,
      enrollmentLog: {
        enrolledAt: originalEnrolledAt ?? new Date().toISOString(),
        adapterId,
        steps: completed,
      },
    }
  })
}

function makeContext(printerId: string, ip: string): RunContext {
  const pgpEnabled = loadSettings().pgpEnabled
  const printerKey = pgpEnabled
    ? listKeys().find(
        (key) => key.assignments.some((assignment) => assignment.purpose === 'printers') || key.isDefault
      )
    : undefined

  return {
    printerId, ip,
    daemonToken: randomBytes(32).toString('hex'),
    clientId: clientId(),
    clientLabel: hostname(),
    clientPublicKey: printerKey?.publicKey,
    clientFingerprint: printerKey?.fingerprint,
    // A recovery finds the daemon's files still there and sends only what changed; a first enrollment
    // finds none there, so the printer reports no checksums and every file is sent.
    sendChangedFilesOnly: true,
  }
}

function enrollStartIndex(enrollStepIds: string[], retryFromStepId?: string): number {
  return retryFromStepId ? Math.max(0, enrollStepIds.indexOf(retryFromStepId)) : 0
}

// Recovery after a firmware update runs this same path against a printer that may already have a
// newer daemon than this app ships. Launched from Force, the owner has said he wants this app's daemon
// on it whatever it has now.
function enrollOpSteps(run: AdapterRun, forced: boolean): OpStep[] {
  const steps = run.adapter.metadata.enrollSteps.map((stepId) => adapterOpStep(run, stepId))

  return forced ? steps : steps.map((step) => keepingNewerInstalledDaemon(step, run))
}

// Opening the run is the enrollment's first touch of the printer. A printer that does not answer
// fails the step the enrollment starts from, where the user can try it again, as it did when that
// step opened the connection itself.
async function openEnrollRun(win: BrowserWindow, adapter: OpenedAdapter, target: AdapterRunTarget, startIndex: number): Promise<AdapterRun | null> {
  try {
    return await withConnectionRetry(() => AdapterRun.open(adapter, target))
  } catch (openError) {
    const { enrollSteps, steps } = adapter.metadata
    const startStep = steps.find((step) => step.id === enrollSteps[startIndex])
    if (!startStep) throw openError
    emitStepFailure(win, makeBaseEvent(target.ctx.printerId, startStep, startIndex, enrollSteps.length), [], openError)

    return null
  }
}

export async function enrollPrinter(
  win: BrowserWindow,
  printerId: string,
  ip: string,
  adapterId: string,
  login: PrinterLogin,
  retryFromStepId?: string,
  forced = false
): Promise<void> {
  // Before the wait for the adapter and the printer, so a cancel pressed during that wait stops the
  // enrollment instead of being forgotten with the last job's.
  clearCancelRequest(printerId)
  await whileEnrolling(adapterId, () => enrollWithAdapter(win, printerId, ip, adapterId, login, retryFromStepId, forced))
}

async function enrollWithAdapter(
  win: BrowserWindow,
  printerId: string,
  ip: string,
  adapterId: string,
  login: PrinterLogin,
  retryFromStepId: string | undefined,
  forced: boolean
): Promise<void> {
  const adapter = await openUsersAdapter(adapterId)
  const startIndex = enrollStartIndex(adapter.metadata.enrollSteps, retryFromStepId)
  const run = await openEnrollRun(win, adapter, { ctx: makeContext(printerId, ip), login }, startIndex)
  if (!run) return

  const result = await runEnrollSteps({ win, printerId, run, steps: enrollOpSteps(run, forced) }, startIndex)
  if (result.failed || result.cancelled) return

  markEnrolled(printerId, adapterId, result.completed, run.context, login)
  // Every step ran and the printer is enrolled. An enrollment the user abandoned, or one a step
  // refused, is not an enrollment and is counted as nothing.
  reportEvent('printer_enrolled', {})
}
