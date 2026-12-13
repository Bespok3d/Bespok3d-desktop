// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useI18n } from '../../../../i18n/context'
import { Button } from '../../../common/Button'
import { BugReportModal } from '../../safety/BugReportModal'

type Translate = ReturnType<typeof useI18n>['t']

function printerNames(printers: { nick: string }[]): string {
  return printers.map((printer) => printer.nick).join(', ')
}

// Says, printer by printer, what changed: some printers may already be without the plugin while
// others still run it, so "nothing was changed" would be false.
function outcomeLines(t: Translate, result: LocalRemoveResult): string[] {
  const removed = result.removedFrom.length > 0 ? [t('store.local_remove.removed_from', { printers: printerNames(result.removedFrom) })] : []
  const failed = result.failedOn.length > 0
    ? [t('store.local_remove.failed_on', { printers: printerNames(result.failedOn) }), t('store.local_remove.copy_kept')]
    : []
  const packageLine = result.packageError ? [t('store.local_remove.copy_not_deleted')] : []

  return [...removed, ...failed, ...packageLine]
}

function technicalDetail(result: LocalRemoveResult): string {
  const printerReasons = result.failedOn.map((failure) => `${failure.nick}: ${failure.reason}`)
  const packageReason = result.packageError ? [result.packageError] : []

  return [...printerReasons, ...packageReason].join('\n')
}

// Shown when removing a sideloaded plugin did not finish everywhere. Retry opens the removal dialog
// again, which lists only the printers the plugin is still on.
export function LocalRemoveIncomplete({ pluginTitle, result, onRetry, onClose }: {
  pluginTitle: string
  result: LocalRemoveResult
  onRetry: () => void
  onClose: () => void
}) {
  const { t } = useI18n()

  return (
    <BugReportModal
      title={t('store.local_remove.incomplete_title', { plugin: pluginTitle })}
      subtitle={outcomeLines(t, result).join(' ')}
      guidance={t('store.local_remove.incomplete_guidance')}
      tech={technicalDetail(result)}
      techTone="danger"
      onClose={onClose}
      actions={<Button variant="primary" onClick={onRetry}>{t('btn.retry')}</Button>}
    />
  )
}
