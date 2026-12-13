// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react'
import type { AdapterListRead } from '../../hooks/adapters'
import { useI18n } from '../../i18n/context'
import { PanelSpinner } from '../common/feedback/PanelSpinner'
import { Button } from '../common/Button'

interface AdapterListGateProps {
  read: AdapterListRead
  children: (adapters: AdapterInfo[]) => ReactNode
}

function AdapterListProblem({ onRetry }: { onRetry: () => void }) {
  const { t } = useI18n()

  return (
    <div role="alert">
      <p className="u-hint">{t('add.adapters_unreadable')}</p>
      <Button variant="ghost" size="sm" onClick={onRetry}>{t('btn.retry')}</Button>
    </div>
  )
}

// A screen sorting devices or offering adapters waits for the list: without it every device reads as
// "not a printer" and no adapter can be chosen, so it shows the wait, or the failure with a way to ask
// again, rather than an empty screen.
export function AdapterListGate({ read, children }: AdapterListGateProps) {
  if (read.adapters) return <>{children(read.adapters)}</>
  if (read.failed) return <AdapterListProblem onRetry={read.retry} />

  return <PanelSpinner />
}
