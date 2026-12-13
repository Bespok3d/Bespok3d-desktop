// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react'

export type ResultRowStatus = 'ok' | 'skipped' | 'failed'

// One line of any batch report: what it was about, how it went, and whatever the line can offer. The
// install results and the printer recovery results both list through here, so one batch reads the same
// wherever it ends. A skipped line is not an error, so only a failed one is read in the error colour.
export function ResultRow({ status, title, message, leading, meta, action, className }: {
  status: ResultRowStatus
  title: ReactNode
  message?: ReactNode
  leading?: ReactNode
  meta?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <li className={className ? `batch-row ${className}` : 'batch-row'} data-ok={status !== 'failed'} data-status={status}>
      {leading}
      <div className="batch-row-main">
        <span className="batch-row-title">{title}</span>
        {message && <span className="ink-3 small">{message}</span>}
      </div>
      {meta}
      {action}
    </li>
  )
}
