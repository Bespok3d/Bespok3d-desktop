// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import { isDaemonRestartMode } from '../components/enrollment'
import { isRemovalMode } from '../components/enrollment/removal-modes'
import type { EnrollMode } from '../components/enrollment'
import { useBatchOps } from '../components/batch-ops'
import { restartAfterReapply } from '../components/batch-ops/restart-after-reapply'
import { useInstallGate } from '../hooks/installGate'
import { EXPECTED_RESTART_GRACE_MS } from '../components/printer-banners'
import { toRecord, pingAndUpdate, applyToId } from '../data/printers'
import type { Printer } from '../data/types'
import { useEnrollGate } from './enroll-gate'
import type { AccessModal, EnrollGate, EnrollModal } from './enroll-gate'

export type AddPrinterModal = { tab: 'scan' | 'manual'; pickedId?: string }

type SetPrinters = (update: Printer[] | ((prev: Printer[]) => Printer[])) => void
type BatchOps = ReturnType<typeof useBatchOps>

interface PrinterActionDeps {
  printers: Printer[]
  setPrinters: SetPrinters
  setSelectedId: (id: string) => void
  setDiscovered: (value: []) => void
  setAddPrinterModal: (value: AddPrinterModal | null) => void
  setEnrollModal: (value: EnrollModal | null) => void
  removePrinter: (id: string) => void
  enrollGate: EnrollGate
  enrollMode: EnrollMode | undefined
  enrollForced: boolean | undefined
  markExpectedRestart: (id: string, durationMs: number) => void
  runRecover: (id: string) => void
  checkAfterTheirRestart: (id: string) => void
}

// Recovery and repair leave a working daemon with the plugins still to put back, so the app re-applies
// them once their modal closes. Reactivation puts them back as one of its own steps, on the printer,
// before the reboot that picks them up: running it again here would repeat the whole job for nothing.
const MODES_THAT_LEAVE_THE_PLUGINS_TO_PUT_BACK: ReadonlySet<EnrollMode> = new Set<EnrollMode>(['recovery', 'repair'])
// The three the Force menu offers. Each one is run on a printer that is already misbehaving and each
// rebuilds the write layer the plugins hang off, which unplugs every one of them, so each ends with
// the plugins put back on. A forced re-enroll that stopped there left the printer able to print with
// every plugin dark, which is what the colours plugin then failed to update over.
const MODES_THE_FORCE_MENU_OFFERS: ReadonlySet<EnrollMode> = new Set<EnrollMode>(['enroll', 'recovery', 'repair'])

export function leavesThePluginsToPutBack(mode: EnrollMode | undefined, forced?: boolean): boolean {
  if (mode === undefined) return false
  if (forced === true && MODES_THE_FORCE_MENU_OFFERS.has(mode)) return true

  return MODES_THAT_LEAVE_THE_PLUGINS_TO_PUT_BACK.has(mode)
}

function showThePrinter(updatedPrinter: Printer, setPrinters: SetPrinters) {
  setPrinters((prev) => prev.map((printer) => (printer.id === updatedPrinter.id ? updatedPrinter : printer)))
}

// Persist the just-enrolled printer and follow up per mode: uninstall removes it, the restart-bearing
// modes mark an expected-restart window, the modes that left the plugins off kick off a recover, and a
// restart the user made runs the check a recover left to it.
export function applyEnrolledOutcome(updatedPrinter: Printer, mode: EnrollMode | undefined, deps: PrinterActionDeps) {
  if (mode && isRemovalMode(mode)) {
    deps.removePrinter(updatedPrinter.id)

    return
  }
  window.b3d.printers.patch(updatedPrinter.id, toRecord(updatedPrinter))
  showThePrinter(updatedPrinter, deps.setPrinters)
  if (mode && isDaemonRestartMode(mode)) deps.markExpectedRestart(updatedPrinter.id, EXPECTED_RESTART_GRACE_MS)
  pingAndUpdate(updatedPrinter, deps.setPrinters)
  if (leavesThePluginsToPutBack(mode, deps.enrollForced)) deps.runRecover(updatedPrinter.id)
  if (mode === 'reboot') deps.checkAfterTheirRestart(updatedPrinter.id)
}

// The printer-lifecycle handlers (add / access-granted / enrolled / rescan / enroll). Built from the
// hook's state setters so useAppCallbacks stays thin composition rather than a 80-line god-hook.
function buildPrinterActions(deps: PrinterActionDeps) {
  function handleAccessGranted(printerId: string) {
    deps.setSelectedId(printerId)
    const printer = deps.printers.find((candidate) => candidate.id === printerId)
    if (printer) pingAndUpdate({ ...printer, status: 'managed' }, deps.setPrinters)
  }
  function handleAddPrinter(printer: Printer) {
    window.b3d.printers.save(toRecord(printer))
    deps.setPrinters((prev) => [...prev, printer])
    deps.setSelectedId(printer.id)
    deps.setDiscovered([])
    deps.setAddPrinterModal(null)
    pingAndUpdate(printer, deps.setPrinters)
    deps.enrollGate.openEnrollOrAccess(printer, true)
  }
  function handleEnrolled(updatedPrinter: Printer) {
    deps.setEnrollModal(null)
    applyEnrolledOutcome(updatedPrinter, deps.enrollMode, deps)
  }
  // The op is already saved while its window waits on the printer's reboot, so only the list catches up:
  // the window stays, and nothing restarts or re-applies until Done.
  function handleOpRecorded(updatedPrinter: Printer) {
    showThePrinter(updatedPrinter, deps.setPrinters)
  }
  function handleRescan() {
    deps.setDiscovered([])
    window.b3d.mdns.stop().then(() => window.b3d.mdns.start())
  }
  function handleEnrollPrinter(id: string, forced?: boolean) {
    const printer = deps.printers.find((candidate) => candidate.id === id)
    if (printer) deps.enrollGate.openEnrollOrAccess(printer, false, forced)
  }

  return { handleAccessGranted, handleAddPrinter, handleEnrolled, handleOpRecorded, handleRescan, handleEnrollPrinter }
}

// The six enroll-gate passthrough fields the modals read (the gate's openEnrollOrAccess stays private).
function gateHandles(gate: EnrollGate) {
  return {
    rootAccessGate: gate.rootAccessGate, setRootAccessGate: gate.setRootAccessGate, retryRootAccessGate: gate.retryRootAccessGate,
    enrollProposal: gate.enrollProposal, setEnrollProposal: gate.setEnrollProposal, confirmEnrollProposal: gate.confirmEnrollProposal,
    reEnrollWarning: gate.reEnrollWarning, setReEnrollWarning: gate.setReEnrollWarning, confirmReEnroll: gate.confirmReEnroll,
    requestReEnroll: gate.requestReEnroll,
  }
}

// Every per-printer toolbar/settings action that just opens enrollment in a specific mode. Recovery and
// repair also come off the Force menu, which hands them forced: a banner calls them with one argument
// and gets the usual refusals. Every mode that works over SSH first checks that root access is on.
function enrollModeHandlers(openEnrollModal: (id: string, mode: EnrollMode, forced?: boolean) => void, openOverSsh: (id: string, mode: EnrollMode, forced?: boolean) => void) {
  return {
    handleViewEnrollmentLog: (id: string) => openEnrollModal(id, 'history'),
    handleUpdateDaemon: (id: string) => openOverSsh(id, 'update-daemon'),
    handleUpdateJinni: (id: string) => openOverSsh(id, 'update-jinni'),
    handleRecoverPrinter: (id: string, forced?: boolean) => openOverSsh(id, 'recovery', forced),
    handleRepairPrinter: (id: string, forced?: boolean) => openOverSsh(id, 'repair', forced),
    handleDeactivatePrinter: (id: string) => openOverSsh(id, 'deactivate'),
    handleReactivatePrinter: (id: string) => openOverSsh(id, 'reactivate'),
    handleUninstallPrinter: (id: string, removeData?: boolean) => openOverSsh(id, removeData ? 'uninstall-with-data' : 'uninstall'),
  }
}

// The batch-op state + run handlers the modals and toolbar read straight through from useBatchOps.
function batchOpHandles(batchOps: BatchOps) {
  return {
    recoveryResults: batchOps.recoveryResults, setRecoveryResults: batchOps.setRecoveryResults, recovering: batchOps.recovering, restartingAfterRecovery: batchOps.restartingAfterRecovery, printerRestarting: batchOps.printerRestarting, restartSeconds: batchOps.restartSeconds,
    updateAllResult: batchOps.updateAllResult, setUpdateAllResult: batchOps.setUpdateAllResult, updatingAll: batchOps.updatingAll,
    installBatchResult: batchOps.installBatchResult, setInstallBatchResult: batchOps.setInstallBatchResult, installingBatch: batchOps.installingBatch, installBatchVariant: batchOps.installBatchVariant, batchProgress: batchOps.batchProgress, uninstallBatchResult: batchOps.uninstallBatchResult, setUninstallBatchResult: batchOps.setUninstallBatchResult, uninstallingBatch: batchOps.uninstallingBatch, handleUninstallBatch: batchOps.runUninstallBatch,
    batchFailure: batchOps.batchFailure, dismissBatchFailure: batchOps.dismissBatchFailure,
    handleRecoverDrift: batchOps.runRecover,
    showPluginsLeftOff: batchOps.showPluginsLeftOff,
    handleUpdateAll: batchOps.askUpdateAll,
    pendingUpdate: batchOps.pendingUpdate, confirmUpdateAll: batchOps.confirmUpdateAll, cancelUpdateAll: batchOps.cancelUpdateAll,
    handleInstallBatch: batchOps.runInstallBatch,
    handleMigrateBatch: batchOps.runMigrateBatch,
  }
}

// A recovery report can open while another printer is selected, such as one held over a quit and shown
// on the next launch, so it names its printer and its plugin links first select that printer.
export function recoveredPrinterHandles(printers: Printer[], recoveryPrinterId: string | null, setSelectedId: (id: string) => void) {
  const recoveredPrinter = printers.find((candidate) => candidate.id === recoveryPrinterId)
  function selectRecoveredPrinter() {
    if (recoveredPrinter) setSelectedId(recoveredPrinter.id)
  }

  return { recoveredPrinterName: recoveredPrinter ? recoveredPrinter.nick || recoveredPrinter.model : undefined, selectRecoveredPrinter }
}

// Recovery ends by restarting the printer, so the app is told to expect it to drop off and come back
// instead of showing it offline. It answers whether it is restarting the printer itself, which is what
// the recovery report goes on to tell the user.
function recoveryRestart(printers: Printer[], restart: { markExpectedRestart: (printerId: string) => void; askForTheirLogin: (printerId: string) => void }) {
  return function restartTheRecoveredPrinter(printerId: string) {
    const printer = printers.find((candidate) => candidate.id === printerId)
    if (!printer) return Promise.resolve(false)

    return restartAfterReapply(printer, restart.markExpectedRestart, restart.askForTheirLogin)
  }
}

// Opening the enroll window by printer id: straight away, or once root access is confirmed on.
function enrollOpeners(printers: Printer[], setEnrollModal: (value: EnrollModal | null) => void, enrollGate: EnrollGate) {
  function openEnrollModal(printerId: string, mode: EnrollMode, forced = false) {
    const printer = printers.find((candidate) => candidate.id === printerId)
    if (printer) setEnrollModal({ printer, mode, forced })
  }
  function openOverSsh(printerId: string, mode: EnrollMode, forced = false) {
    const printer = printers.find((candidate) => candidate.id === printerId)
    if (printer) enrollGate.openBehindRootGate(printer, mode, forced)
  }

  return { openEnrollModal, openOverSsh }
}

export function useAppCallbacks(
  printers: Printer[],
  setPrinters: SetPrinters,
  setSelectedId: (id: string) => void,
  setDiscovered: (value: []) => void,
  removePrinter: (id: string) => void,
) {
  const [enrollModal, setEnrollModal] = useState<EnrollModal | null>(null)
  const [accessModal, setAccessModal] = useState<AccessModal | null>(null)
  const [addPrinterModal, setAddPrinterModal] = useState<AddPrinterModal | null>(null)
  const enrollGate = useEnrollGate(setEnrollModal, setAccessModal)
  const { openEnrollModal, openOverSsh } = enrollOpeners(printers, setEnrollModal, enrollGate)
  // The one install gate, made here so every install path shares it: the batch ops take it as an
  // argument and the store panel reads it from the context App puts it in.
  const installGate = useInstallGate()
  const batchOps = useBatchOps(printers, setPrinters, installGate.beforeInstall, recoveryRestart(printers, {
    markExpectedRestart: (printerId) => markExpectedRestart(printerId, EXPECTED_RESTART_GRACE_MS),
    askForTheirLogin: (printerId) => openOverSsh(printerId, 'reboot'),
  }), enrollModal !== null)
  function markExpectedRestart(printerId: string, durationMs: number) {
    setPrinters(applyToId(printerId, { expectedRestartUntil: Date.now() + durationMs }))
  }
  const actions = buildPrinterActions({
    printers, setPrinters, setSelectedId, setDiscovered, setAddPrinterModal, setEnrollModal,
    removePrinter, enrollGate, enrollMode: enrollModal?.mode, enrollForced: enrollModal?.forced, markExpectedRestart, runRecover: batchOps.runRecover,
    checkAfterTheirRestart: batchOps.checkAfterTheirRestart,
  })

  return {
    enrollModal, setEnrollModal, accessModal, setAccessModal,
    addPrinterModal, setAddPrinterModal, markExpectedRestart, installGate,
    openAdd: (pickedId?: string) => setAddPrinterModal({ tab: 'scan', pickedId }),
    openManual: () => setAddPrinterModal({ tab: 'manual' }),
    handleReboot: (id: string) => openOverSsh(id, 'reboot'),
    ...actions,
    ...gateHandles(enrollGate),
    ...enrollModeHandlers(openEnrollModal, openOverSsh),
    ...batchOpHandles(batchOps),
    ...recoveredPrinterHandles(printers, batchOps.recoveryPrinterId, setSelectedId),
  }
}

export type AppActions = ReturnType<typeof useAppCallbacks>
