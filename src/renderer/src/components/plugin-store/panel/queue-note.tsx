// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useI18n } from '../../../i18n/context'
import { IconCheck } from '../../../design-system/icons'

export function QueueNote() {
  const { t } = useI18n()

  return (
    <div className="queue-note" role="status">
      <IconCheck size={14} />
      <span>{t('panel.queue.note')}</span>
    </div>
  )
}
