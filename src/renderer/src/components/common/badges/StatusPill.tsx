// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useI18n } from '../../../i18n/context'

export type StatusKind = 'installed' | 'update' | 'disabled' | 'failed' | 'local' | 'queued'
export type PluginStatus = StatusKind

const STATUS_TONE: Record<StatusKind, string> = {
  installed: 'ok',
  update: 'info',
  disabled: 'neutral',
  failed: 'err',
  local: 'neutral',
  queued: 'info',
}

export function StatusPill({ status }: { status: StatusKind }) {
  const { t } = useI18n()

  return (
    <span className="status-pill" data-tone={STATUS_TONE[status]}>
      <span className="status-dot" aria-hidden="true" />
      {t(`status.${status}`)}
    </span>
  )
}
