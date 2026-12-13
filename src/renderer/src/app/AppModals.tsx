// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useCallback, useState } from 'react'
import { useI18n } from '../i18n/context'
import { Enrollment } from '../components/enrollment'
import { RequestAccessModal } from '../components/access/RequestAccessModal'
import { ConfirmActionDialog } from '../components/common/overlay/ConfirmActionDialog'
import { BatchOpModal } from '../components/batch-ops'
import { AddPrinter } from '../components/add-printer'
import { UpdateModal } from '../components/app-update/UpdateModal'
import { UsageReportingRequest } from '../components/settings/panes/usage-reporting/UsageReportingRequest'
import { ChannelsIntro } from '../components/channels-intro/ChannelsIntro'
import { InstallGateModals } from '../components/install-gate'
import { UpdateConfirmGate } from '../components/update-confirm/UpdateConfirmGate'
import { useAppUpdate } from '../components/app-update/useAppUpdate'
import { EXPECTED_RESTART_GRACE_MS } from '../components/printer-banners'
import type { Printer } from '../data/types'
import type { DiscoveredPrinterRecord } from '../env'
import type { AppActions } from './callbacks'

function AccessGateModals({ actions }: { actions: AppActions }) {
  const { t } = useI18n()
  const accessModal = actions.accessModal

  return (
    <>
      {accessModal && <RequestAccessModal printer={accessModal.printer} state={accessModal.state} onClose={() => actions.setAccessModal(null)} onGranted={actions.handleAccessGranted} onReEnroll={() => actions.requestReEnroll(accessModal)} />}
      {actions.reEnrollWarning && <ConfirmActionDialog
        title={t('access.reenroll.title', { name: actions.reEnrollWarning.printer.nick || actions.reEnrollWarning.printer.model })}
        summary={t('access.reenroll.summary')}
        detail={t('access.reenroll.detail')}
        confirmLabel={t('access.reenroll.confirm')}
        danger
        onConfirm={actions.confirmReEnroll}
        onCancel={() => actions.setReEnrollWarning(null)}
      />}
    </>
  )
}

export function AppModals({ actions, discovered, existingPrinters, onOpenPlugin }: { actions: AppActions; discovered: DiscoveredPrinterRecord[]; existingPrinters: Printer[]; onOpenPlugin: (pluginId: string) => void }) {
  const { t } = useI18n()
  const appUpdate = useAppUpdate()
  const enrollModal = actions.enrollModal
  const [usageQuestionSettled, setUsageQuestionSettled] = useState(false)
  const settleUsageQuestion = useCallback(function settleUsageQuestion() { setUsageQuestionSettled(true) }, [])
  // One batch runs at a time, so all four modals are handed the same refusal and each shows it only
  // when it is the one that was refused. Opening a plugin's page is the same everywhere too.
  const everyBatchModal = { failure: actions.batchFailure, onDismissFailure: actions.dismissBatchFailure, onRepairPrinter: actions.handleRepairPrinter, onOpenPlugin }

  return (
    <>
      <UsageReportingRequest onSettled={settleUsageQuestion} />
      <ChannelsIntro printerCount={existingPrinters.length} usageQuestionSettled={usageQuestionSettled} />
      {appUpdate.showModal && appUpdate.update && (
        <UpdateModal
          update={appUpdate.update}
          progressPercent={appUpdate.progressPercent}
          downloaded={appUpdate.downloaded}
          downloadRequested={appUpdate.downloadRequested}
          errorMessage={appUpdate.errorMessage}
          onInstall={appUpdate.installNow}
          onDownload={appUpdate.download}
          onOpenDownload={appUpdate.openDownload}
          onLater={appUpdate.dismiss}
        />
      )}
      {/* A forced repair that escalates to recovery stays forced: he already answered that question. A rebuild is forced always, since the recovery it follows has already failed. */}
      {enrollModal && (
        <Enrollment
          key={`${enrollModal.printer.id}-${enrollModal.mode}`}
          printer={enrollModal.printer}
          mode={enrollModal.mode}
          fromAdd={enrollModal.fromAdd}
          forced={enrollModal.forced}
          onEnrolled={actions.handleEnrolled}
          onOpRecorded={actions.handleOpRecorded}
          onPluginsLeftOff={actions.showPluginsLeftOff}
          onClose={() => actions.setEnrollModal(null)}
          onEscalateRecovery={() => actions.handleRecoverPrinter(enrollModal.printer.id, enrollModal.forced)} onRebuildPrinter={() => actions.handleEnrollPrinter(enrollModal.printer.id, true)}
          onExpectedRestart={(printerId) => actions.markExpectedRestart(printerId, EXPECTED_RESTART_GRACE_MS)}
        />
      )}
      <AccessGateModals actions={actions} />
      {actions.rootAccessGate && (
        <ConfirmActionDialog
          title={t('enroll.ssh_closed_title')}
          summary={t('enroll.ssh_closed_summary', { name: actions.rootAccessGate.printer.nick })}
          detail={t('enroll.ssh_closed_detail')}
          confirmLabel={t('enroll.ssh_retry')}
          onConfirm={actions.retryRootAccessGate}
          onCancel={() => actions.setRootAccessGate(null)}
        />
      )}
      {actions.enrollProposal && (
        <ConfirmActionDialog
          title={t('enroll.propose_title', { name: actions.enrollProposal.nick })}
          summary={t('enroll.propose_summary')}
          detail={t('enroll.propose_detail')}
          confirmLabel={t('enroll.propose_confirm')}
          onConfirm={actions.confirmEnrollProposal}
          onCancel={() => actions.setEnrollProposal(null)}
        />
      )}
      <UpdateConfirmGate pending={actions.pendingUpdate} printers={existingPrinters} onConfirm={actions.confirmUpdateAll} onCancel={actions.cancelUpdateAll} />
      <InstallGateModals gate={actions.installGate} />
      <BatchOpModal variant="recovery" busy={actions.recovering} result={actions.recoveryResults} progress={actions.batchProgress} restarting={actions.restartingAfterRecovery} printerRestarting={actions.printerRestarting} restartSeconds={actions.restartSeconds} {...everyBatchModal} printerName={actions.recoveredPrinterName} onOpenPlugin={(pluginId) => { actions.selectRecoveredPrinter(); onOpenPlugin(pluginId) }} onClose={() => actions.setRecoveryResults(null)} />
      <BatchOpModal variant="update" busy={actions.updatingAll} result={actions.updateAllResult} progress={actions.batchProgress} {...everyBatchModal} onClose={() => actions.setUpdateAllResult(null)} />
      <BatchOpModal variant={actions.installBatchVariant} busy={actions.installingBatch} result={actions.installBatchResult} progress={actions.batchProgress} {...everyBatchModal} onClose={() => actions.setInstallBatchResult(null)} />
      <BatchOpModal variant="uninstall" busy={actions.uninstallingBatch} result={actions.uninstallBatchResult} {...everyBatchModal} onClose={() => actions.setUninstallBatchResult(null)} />
      {actions.addPrinterModal && (
        <AddPrinter
          initialTab={actions.addPrinterModal.tab}
          initialPickedId={actions.addPrinterModal.pickedId}
          discovered={discovered}
          existingPrinters={existingPrinters}
          onAdd={actions.handleAddPrinter}
          onClose={() => actions.setAddPrinterModal(null)}
        />
      )}
    </>
  )
}
