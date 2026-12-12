// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react'
import type { PluginRecoveryResult } from '@bespok3d/contract'
import type { BatchResult, ManifestWarning } from '../../../../main/daemon-client/batch-result'
import { useI18n } from '../../i18n/context'
import { Explainer } from '../common/content/Explainer'
import { Button } from '../common/Button'
import { useClipboard } from '../common/hooks/useClipboard'
import { BatchReportModal } from './ReportModal'
import { buildBatchReport } from './report-text'
import { diagnosisText, NOT_INSTALLED_REASON } from './diagnosis'
import { PRINTER_SETUP_ROW, isSetupRepairOnly } from './setup-repair'
import { somePluginNotPutBack } from '../../utils/plugins-left-off'
import './batch-ops.css'
import type { BatchVariant } from './variant'
import type { RecoveryRestart } from './recover-op'

type RowStatus = 'ok' | 'skipped' | 'failed'

const ROW_ICON: Record<RowStatus, string> = { ok: '✓', skipped: '−', failed: '✕' }
const ROW_COLOR: Record<RowStatus, string> = { ok: 'var(--green)', skipped: 'var(--ink-3)', failed: 'var(--red)' }

function rowStatus(ok: boolean, skipped: boolean): RowStatus {
  if (ok) return 'ok'

  return skipped ? 'skipped' : 'failed'
}

// A plugin the batch could not simply get through reads the same way whatever went wrong with it: a
// warning mark, one line saying what happened, and the printer's own words behind the disclosure. What
// differs is whether there is anything the user can do about it from here, so that is what the caller
// supplies.
function BatchWarningRow({ brief, detail, action }: { brief: string; detail: string; action?: ReactNode }) {
  return (
    <div className="recovery-row warn">
      <span aria-hidden className="recovery-warn-icon">⚠</span>
      <span className="u-flex-1">
        <Explainer brief={brief} detail={detail} />
      </span>
      {action}
    </div>
  )
}

// A plugin that came back running, but not holding the files it shipped: another installed plugin
// edits them on the printer, and the printer keeps no packaged copy to put back. Recovery says so and
// leaves the plugin alone; only the user decides whether to reinstall it.
function ChangedFilesRow({ pluginId, onReinstall }: { pluginId: string; onReinstall: () => void }) {
  const { t } = useI18n()

  return (
    <BatchWarningRow
      brief={t('recovery_results.files_changed', { plugin: pluginId })}
      detail={t('recovery_results.files_changed_detail', { plugin: pluginId })}
      action={<Button variant="outline" size="sm" onClick={onReinstall}>{t('btn.reinstall')}</Button>}
    />
  )
}

// A plugin the printer walked past because it could not read the plugin's own manifest. Nothing was
// installed, updated or removed for it, so it is not a row of the batch: it is the printer naming the
// one plugin it cannot account for, alongside what it could not make sense of. There is nothing to
// offer the user here: the plugin's own files are what has to be put right.
function UnreadablePluginRow({ warning }: { warning: ManifestWarning }) {
  const { t } = useI18n()

  return (
    <BatchWarningRow
      brief={t('batch_results.unreadable_plugin', { plugin: warning.plugin })}
      detail={`${diagnosisText(t, warning.problem)} ${warning.detail}`}
    />
  )
}

function RecoveryResultItem({ result, onOpenPluginPage }: { result: PluginRecoveryResult; onOpenPluginPage: (pluginId: string) => void }) {
  const { t } = useI18n()
  const { pluginId, ok, skipped, reason, autoDeactivated, fixDetail, changedFiles } = result
  // A plugin a safety fixer disabled is highlighted so it stands out from the routine rows.
  if (autoDeactivated) {
    return (
      <div className="recovery-row warn">
        <span aria-hidden className="recovery-warn-icon">⚠</span>
        <Explainer brief={diagnosisText(t, reason)} detail={diagnosisText(t, fixDetail || reason)} />
      </div>
    )
  }
  if (changedFiles && changedFiles.length > 0) {
    return <ChangedFilesRow pluginId={pluginId} onReinstall={() => onOpenPluginPage(pluginId)} />
  }
  const status = rowStatus(ok, skipped)
  const icon = ROW_ICON[status]
  const iconColor = ROW_COLOR[status]
  // The printer's own setup is not a plugin: it has no page to open. Its cross already says it was not
  // put right, and the printer's reason for it is internal wording in English, so the row shows no reason.
  const isSetupRow = pluginId === PRINTER_SETUP_ROW
  // A plugin that did not go through and the printer said why. A plugin the printer simply walked past
  // says nothing and needs nothing: there is nothing for the user to put right.
  const needsPuttingRight = !ok && Boolean(reason) && !isSetupRow
  const wasNotInstalled = skipped && reason === NOT_INSTALLED_REASON

  return (
    <div className="recovery-row">
      <span style={{ color: iconColor, fontWeight: 600, width: 16 }}>{icon}</span>
      <span className="u-flex-1">{isSetupRow ? t('recovery_results.setup_row') : pluginId}</span>
      {(needsPuttingRight || wasNotInstalled) && (
        <span className="u-hint">{diagnosisText(t, reason)}</span>
      )}
      {/* A plugin that did not go through is a dead end in this list: the batch is over and it will not
          be retried. Its own page is where installing it resolves what it is missing, so that is the way
          out offered here, rather than leaving the user with a failed row and a Close button. A plugin
          the printer left out because something it needs is not there is the same dead end as one that
          failed outright, and its page is the same way out: it is where that missing plugin is fetched. */}
      {needsPuttingRight && (
        <Button variant="outline" size="sm" onClick={() => onOpenPluginPage(pluginId)}>{t('btn.fix')}</Button>
      )}
    </div>
  )
}

const RESULT_PREFIX: Record<BatchVariant, string> = {
  recovery: 'recovery_results',
  update: 'update_results',
  install: 'install_results',
  uninstall: 'uninstall_results',
  migration: 'migration_results',
  'migration-in-place': 'migration_change_results',
}

const RESTART_HINT: Record<RecoveryRestart, string | null> = {
  none: null,
  restarted: 'recovery_results.restarting',
  'not-back': 'recovery_results.not_back',
}

// The printer calls a batch fine with a plugin it could not read, and calls a recovery fine with some
// plugins not put back; the report must say neither went through.
function wentWell(variant: BatchVariant, results: BatchResult): boolean {
  if (variant !== 'recovery') return results.ok && !results.manifestWarnings?.length

  return !somePluginNotPutBack(results)
}

// A recovery that only put the printer's setup right put no plugin back, so its summary and restart
// note say what it did do instead of speaking of the plugins.
function summaryKey(prefix: string, results: BatchResult, allWentWell: boolean): string {
  const outcome = allWentWell ? 'summary_ok' : 'summary_errors'
  if (isSetupRepairOnly(results.results)) return `recovery_results.setup_${outcome}`

  return `${prefix}.${outcome}`
}

function restartHintKey(restarting: RecoveryRestart, results: BatchResult): string | null {
  if (restarting === 'restarted' && isSetupRepairOnly(results.results)) return 'recovery_results.setup_restarting'

  return RESTART_HINT[restarting]
}

export function OtaRecoveryResultsModal({ results, onOpenPlugin, onClose, variant = 'recovery', restarting = 'none', printerName }: { results: BatchResult; onOpenPlugin: (pluginId: string) => void; onClose: () => void; variant?: BatchVariant; restarting?: RecoveryRestart; printerName?: string }) {
  const { t } = useI18n()
  const { copied, copy } = useClipboard()
  const prefix = RESULT_PREFIX[variant]
  const restartHint = restartHintKey(restarting, results)
  const allWentWell = wentWell(variant, results)
  const title = allWentWell ? t(`${prefix}.title_ok`) : t(`${prefix}.title_errors`)
  const summary = t(summaryKey(prefix, results, allWentWell))
  function openItsOwnPage(pluginId: string) {
    onOpenPlugin(pluginId)
    onClose()
  }
  // What the user can send on when the batch ends badly. The rows say what happened in the app's own
  // words; the report carries the printer's, for every plugin, which is what whoever reads the issue
  // needs and what a screenshot of this modal loses.
  const reportAction = allWentWell ? undefined : (
    <Button variant="outline" size="sm" onClick={() => copy(buildBatchReport(variant, results, allWentWell))}>
      {copied ? t('install_error.copied') : t('install_error.copy')}
    </Button>
  )

  return (
    <BatchReportModal title={title} summary={summary} summaryTone={allWentWell ? 'ok' : 'bad'} size="size-md" action={reportAction} onClose={onClose}>
      {printerName && <p className="u-hint">{t('recovery_results.printer', { printer: printerName })}</p>}
      {restartHint && <p className="u-hint">{t(restartHint)}</p>}
      <div className="recovery-list">
        {results.manifestWarnings?.map((warning) => (
          <UnreadablePluginRow key={warning.plugin} warning={warning} />
        ))}
        {results.results.map((pluginResult) => (
          <RecoveryResultItem key={pluginResult.pluginId} result={pluginResult} onOpenPluginPage={openItsOwnPage} />
        ))}
      </div>
    </BatchReportModal>
  )
}
