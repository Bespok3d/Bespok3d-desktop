// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import { useI18n } from '../../../i18n/context'
import { IconAlert, IconCheck } from '../../../design-system/icons'
import type { InstallBlock } from './install-gate'

// The single "why is this blocked" surface: one plain line, a More toggle for the detail, and a
// Configure button when the block is something the user can fix in the settings.
export function BlockNote({ block, onConfigure }: { block: InstallBlock; onConfigure: () => void }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const line = block.reason === 'no_printer' ? block.brief : t(`panel.block.${block.reason}`)

  return (
    <div className="block-note">
      <div className="block-note-line">
        <IconAlert size={14} />
        <span>{line}</span>
        <button type="button" className="btn btn-link btn-sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t('btn.less') : t('btn.more')}</button>
        {block.action === 'configure' && <button type="button" className="btn btn-ghost btn-sm" onClick={onConfigure}>{t('btn.configure')}</button>}
      </div>
      {open && <p className="block-note-detail ink-3 small">{block.detail}</p>}
    </div>
  )
}

export function QueueNote() {
  const { t } = useI18n()

  return (
    <div className="queue-note" role="status">
      <IconCheck size={14} />
      <span>{t('panel.queue.note')}</span>
    </div>
  )
}
