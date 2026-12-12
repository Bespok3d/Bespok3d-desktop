// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { type BrowserWindow } from 'electron'
import { handleFromApp } from '../app-ipc'
import { updatePrinter, removePrinter, resolveLiveAddress, loadPrinters } from '../printers'
import type { PrinterRecord } from '../printers'
import type { PrinterLogin } from '../printers/ssh-login'
import type { AdapterRun } from '../adapters/adapter-run'
import { openEscapeRun } from '../adapters/escape-run'
import type { OpStep } from './op-runner'
import { adapterOpSteps, openOpRun, opRunTarget, runAdapterOp } from './adapter-context'
import { waitForRunDaemon } from './daemon-log'
import { getManagedRecord, recordOrThrow } from '../daemon-client/status'
import { deactivateAll, teardownDaemon, recoverPackages } from '../daemon-client/client'
import { watchInstallProgress } from '../daemon-client/feeds/install-progress'
import type { BatchResult } from '../daemon-client/batch-result'
import { clearCancelRequest } from './cancel-requests'
import { runRepair, runUpdateDaemon, runUpdateJinni } from './daemon-ops'
import { waitForThePrinterToComeBack } from './reboot-wait'
import { restoreChangedFiles } from '../store/restore-changed-files'

// Every op below is the same sandwich: what the DAEMON has to do (stop the plugins, tear them down,
// put them back) is the app's, and what has to change on the printer's own filesystem is the
// adapter's, read off its lifecycle. Nothing here knows what a printer's boot sequence looks like.
//
// Deactivate and uninstall are that sandwich in the same order: the daemon does its half to the
// plugins, then the adapter does its half to the printer's own files.
function daemonThenDevice(run: AdapterRun, daemonStep: OpStep, deviceStepIds: string[]): OpStep[] {
  return [daemonStep, ...adapterOpSteps(run, deviceStepIds)]
}

function stopPluginsStep(record: PrinterRecord): OpStep {
  return {
    id: 'stop-plugins',
    label: 'Stopping plugin services',
    detail: 'Daemon stops all plugin services and removes autostart links',
    run: async () => { await deactivateAll(record) },
  }
}

// The way back to stock runs the adapter copy this printer last ran, never the list's newest.
async function runDeactivate(win: BrowserWindow, printerId: string, ip: string, login: PrinterLogin): Promise<void> {
  const record = getManagedRecord(printerId)
  clearCancelRequest(printerId)
  const run = await openEscapeRun(record.adapter, opRunTarget(printerId, ip, login, record))
  await runAdapterOp(win, printerId, run, daemonThenDevice(run, stopPluginsStep(record), run.adapter.metadata.lifecycle.deactivate))
  updatePrinter(printerId, { deactivated: true, status: 'deactivated', deactivatedAt: new Date().toISOString() })
}

// The printer's live feed stays open for the whole recovery: it is how the request knows the printer
// is still at work, and keeps waiting through a long safety net instead of reporting a failure.
async function reapplyPlugins(record: PrinterRecord): Promise<BatchResult> {
  await restoreChangedFiles(record)
  const closeProgress = await watchInstallProgress(record, () => {})

  return recoverPackages(record).finally(closeProgress)
}

// Answers what re-applying the plugins did to each one. A plugin the printer could not put back is
// switched off, and the step itself still passes, so this answer is the only place the user learns of it.
async function runReactivate(win: BrowserWindow, printerId: string, ip: string, login: PrinterLogin): Promise<BatchResult> {
  var reapplied: BatchResult = { ok: true, results: [] }
  const record = recordOrThrow(printerId)
  const run = await openOpRun(record.adapter, opRunTarget(printerId, ip, login, record))
  await runAdapterOp(win, printerId, run, [
    ...adapterOpSteps(run, run.adapter.metadata.lifecycle.reactivate),
    { id: 'verify-daemon', label: 'Verifying the daemon', detail: 'Waits for the daemon to accept connections on port 4269', run: () => waitForRunDaemon(run) },
    { id: 're-apply-plugins', label: 'Re-applying plugins', detail: 'Rebuilds plugin links and dependencies, then restarts services once', run: async () => { reapplied = await reapplyPlugins(record) } },
  ])
  updatePrinter(printerId, { deactivated: false, status: 'managed', deactivatedAt: undefined })

  return reapplied
}

function teardownDaemonStep(record: PrinterRecord, removeData: boolean): OpStep {
  return {
    id: 'teardown-daemon',
    label: 'Uninstalling plugins',
    detail: 'Daemon uninstalls all plugins and reverts applied patches',
    run: async () => { await teardownDaemon(record, removeData) },
  }
}

async function runUninstall(win: BrowserWindow, printerId: string, ip: string, login: PrinterLogin, removeData: boolean): Promise<void> {
  const record = getManagedRecord(printerId)
  const run = await openOpRun(record.adapter, opRunTarget(printerId, ip, login, record))
  await runAdapterOp(win, printerId, run, daemonThenDevice(run, teardownDaemonStep(record, removeData), run.adapter.metadata.lifecycle.remove))
  removePrinter(printerId)
}

// Some states clear only on a power cycle, and stopping, restarting or removing bespok3d leaves the
// printer running something other than what is now on disk. The adapter asks for the power cycle (it
// knows how this printer is told to go down, and that the connection dying IS the reboot happening);
// the wait is the app's, so the screen never says the printer is back while it is still down.
// A reboot alone can run with no record: removing bespok3d deletes the record before the reboot that
// follows it, so the adapter then comes from what the caller still knows about the printer.
async function runReboot(win: BrowserWindow, printerId: string, ip: string, login: PrinterLogin, adapterId = ''): Promise<void> {
  const record = loadPrinters().find((candidate) => candidate.id === printerId)
  const rebootAdapterId = record?.adapter ?? adapterId
  if (!rebootAdapterId) throw new Error('adapter not found')
  const run = await openOpRun(rebootAdapterId, opRunTarget(printerId, ip, login, record))
  await runAdapterOp(win, printerId, run, [
    ...adapterOpSteps(run, run.adapter.metadata.lifecycle.reboot),
    {
      id: 'wait-for-reconnect',
      label: 'Waiting for your printer',
      detail: 'Waits for the printer to come back and rejoin the network',
      run: () => waitForThePrinterToComeBack(ip, login.port),
    },
  ])
}

// The address an SSH op should connect to: the one the printer answers on right now, found by probing
// its recorded IP plus every fresh discovery sighting. A printer whose DHCP lease moved (or is
// flip-flopping between two leases) is followed to its live address instead of the renderer's possibly
// stale IP, so an op never connects to the old lease; the click-time IP is the fallback.
async function opAddress(printerId: string, hintIp: string): Promise<string> {
  return (await resolveLiveAddress(printerId)) || hintIp
}

export function registerPrinterOperationHandlers(getMainWindow: () => BrowserWindow): void {
  handleFromApp('printer:update-daemon', async (_ev, printerId: string, ip: string, login: PrinterLogin) =>
    runUpdateDaemon(getMainWindow(), printerId, await opAddress(printerId, ip), login)
  )
  handleFromApp('printer:update-jinni', async (_ev, printerId: string, ip: string, login: PrinterLogin) =>
    runUpdateJinni(getMainWindow(), printerId, await opAddress(printerId, ip), login)
  )
  handleFromApp('printer:deactivate', async (_ev, printerId: string, ip: string, login: PrinterLogin) =>
    runDeactivate(getMainWindow(), printerId, await opAddress(printerId, ip), login)
  )
  handleFromApp('printer:reactivate', async (_ev, printerId: string, ip: string, login: PrinterLogin) =>
    runReactivate(getMainWindow(), printerId, await opAddress(printerId, ip), login)
  )
  handleFromApp('printer:uninstall', async (_ev, printerId: string, ip: string, login: PrinterLogin, removeData?: boolean) =>
    runUninstall(getMainWindow(), printerId, await opAddress(printerId, ip), login, removeData === true)
  )
  handleFromApp('printer:reboot', async (_ev, printerId: string, ip: string, login: PrinterLogin, adapterId?: string) =>
    runReboot(getMainWindow(), printerId, await opAddress(printerId, ip), login, adapterId)
  )
  handleFromApp('printer:repair', async (_ev, printerId: string, ip: string, login: PrinterLogin, forced?: boolean) =>
    runRepair(getMainWindow(), printerId, await opAddress(printerId, ip), login, forced)
  )
}
