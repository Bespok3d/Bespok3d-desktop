// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useI18n } from '../../../../i18n/context'
import { Spinner } from '../../../common/feedback/Spinner'
import { ProgressBar } from '../../../common/feedback/ProgressBar'

interface CardProgressProps {
  stepLabel: string
  // Only while the file is still going to the printer; absent after it, when the length is unknown.
  percent?: number
}

export function CardProgress({ stepLabel, percent }: CardProgressProps) {
  const { t } = useI18n()

  return (
    <div className="card-foot card-progress" aria-live="polite">
      <div className="card-progress-line">
        <Spinner />
        <span className="card-progress-step">{stepLabel || t('install.zone.working')}</span>
        {percent !== undefined && <span className="mono card-progress-pct">{t('store.card.percent', { percent: Math.round(percent) })}</span>}
      </div>
      <ProgressBar percent={percent} label={t('store.card.installing')} />
    </div>
  )
}
