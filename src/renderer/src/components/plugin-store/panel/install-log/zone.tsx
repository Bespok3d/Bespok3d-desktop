// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import { useI18n } from '../../../../i18n/context'
import { ProgressBar } from '../../../common/feedback/ProgressBar'
import { Spinner } from '../../../common/feedback/Spinner'
import { IconCheckCircle, IconAlert, IconChevron } from '../../../../design-system/icons'
import { InstallLogModal } from './log-modal'

export function InstallZone({ phase, stepLabel, log, pluginName, uploadPercent, onOpenLive }: {
  phase: 'idle' | 'working' | 'error'
  stepLabel: string
  log: InstallLog | null
  pluginName: string
  uploadPercent?: number
  onOpenLive?: () => void
}) {
  const { t } = useI18n()
  const [modalOpen, setModalOpen] = useState(false)

  if (phase === 'working') return (
    <button type="button" className="install-zone" data-tone="working" aria-live="polite" onClick={onOpenLive}>
      <div className="install-zone-line">
        <Spinner />
        <span>{stepLabel || t('install.zone.working')}</span>
        {uploadPercent !== undefined && <span className="mono ink-3">{t('store.card.percent', { percent: Math.round(uploadPercent) })}</span>}
      </div>
      <ProgressBar label={t('install.zone.working')} percent={uploadPercent} />
    </button>
  )

  if (!log) return null

  const totalItems = log.phases.reduce((acc, logPhase) => acc + logPhase.items.length, 0)

  return (
    <>
      <button type="button" className="install-zone" data-tone={log.ok ? 'ok' : 'err'} onClick={() => setModalOpen(true)}>
        {log.ok ? <IconCheckCircle size={14} /> : <IconAlert size={14} />}
        {log.ok ? t('install.zone.done', { steps: totalItems }) : t('install.zone.failed')}
        <IconChevron size={14} />
      </button>
      {modalOpen && (
        <InstallLogModal log={log} pluginName={pluginName} onClose={() => setModalOpen(false)} />
      )}
    </>
  )
}
