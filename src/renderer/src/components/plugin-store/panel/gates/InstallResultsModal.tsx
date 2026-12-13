// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useI18n } from '../../../../i18n/context'
import { Button } from '../../../common/Button'
import { ChannelMark } from '../../../common/badges/ChannelMark'
import { BatchReportModal } from '../../../batch-ops/ReportModal'
import { ResultRow } from '../../../batch-ops/ResultRow'
import { PluginCategoryIcon } from '../../PluginCategoryIcon'
import type { ReleaseChannel } from '../../../../data/types'

export interface InstallResult {
  pluginId: string
  title: string
  category: string
  version: string
  channel: ReleaseChannel
  ok: boolean
  message?: string
}

type Translate = ReturnType<typeof useI18n>['t']

function resultTitle(t: Translate, results: readonly InstallResult[]): string {
  const [first] = results
  if (results.length === 1 && first) return t(first.ok ? 'batch.single.ok' : 'batch.single.failed', { name: first.title })
  const okCount = results.filter((result) => result.ok).length

  return t('batch.summary.title', { ok: okCount, total: results.length })
}

// What a store install, update or switch of one or several plugins came to, one row each. It lists
// through the same shell and rows as the printer's batch report, so the two read as one thing.
export function InstallResultsModal({ results, onClose, onOpen }: {
  results: readonly InstallResult[]
  onClose: () => void
  onOpen?: (pluginId: string) => void
}) {
  const { t } = useI18n()
  const allOk = results.every((result) => result.ok)

  return (
    <BatchReportModal title={resultTitle(t, results)} summaryTone={allOk ? 'ok' : 'bad'} size="size-sm" onClose={onClose}>
      <ul className="batch-list">
        {results.map((result) => (
          <ResultRow
            key={result.pluginId}
            status={result.ok ? 'ok' : 'failed'}
            leading={<PluginCategoryIcon category={result.category} size={16} />}
            title={result.title}
            message={result.message ?? t(result.ok ? 'batch.row.ok' : 'batch.row.failed')}
            meta={<><ChannelMark channel={result.channel} size="sm" /><span className="mono small">{result.version}</span></>}
            action={onOpen && <Button variant="ghost" size="sm" onClick={() => onOpen(result.pluginId)}>{t('btn.open')}</Button>}
          />
        ))}
      </ul>
    </BatchReportModal>
  )
}
