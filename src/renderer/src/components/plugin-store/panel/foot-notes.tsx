// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import { useI18n } from '../../../i18n/context'
import { Button } from '../../common/Button'
import { IconAlert } from '../../../design-system/icons'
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
        <Button variant="ghost" size="sm" className="btn-link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t('btn.less') : t('btn.more')}</Button>
        {block.action === 'configure' && <Button variant="ghost" size="sm" onClick={onConfigure}>{t('btn.configure')}</Button>}
      </div>
      {open && <p className="block-note-detail ink-3 small">{block.detail}</p>}
    </div>
  )
}
