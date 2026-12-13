// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import type { ComponentType, ReactNode } from 'react'
import { useI18n } from '../../../i18n/context'
import { Modal } from './Modal'
import { IconAlert, IconInfo, IconTrash } from '../../../design-system/icons'
import type { IconProps } from '../../../design-system/icons'
import { Disclosure } from '../content/Disclosure'

export type ConfirmTone = 'warn' | 'err' | 'info'

const TONE_ICON: Record<ConfirmTone, ComponentType<IconProps>> = { warn: IconAlert, err: IconTrash, info: IconInfo }

export interface ConfirmActionDialogProps {
  title: string
  summary: string
  detail: string
  confirmLabel: string
  danger?: boolean
  // The mark in the head. A danger dialog reads as an error, any other as information, unless told.
  tone?: ConfirmTone
  icon?: ComponentType<IconProps>
  suppressKey?: string
  // Extra controls rendered above the action buttons (e.g. an opt-in toggle that changes what the
  // confirm does). The caller owns the control's state and reads it in onConfirm.
  extra?: ReactNode
  // The confirm is under way (a step it waits for is still running), so it cannot be pressed again.
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}

function useSuppress(suppressKey: string | undefined): [boolean, (v: boolean) => void] {
  const stored = suppressKey ? localStorage.getItem(suppressKey) === 'true' : false
  const [suppressed, setSuppressed] = useState(stored)
  function toggle(value: boolean) {
    setSuppressed(value)
    if (suppressKey) localStorage.setItem(suppressKey, String(value))
  }

  return [suppressed, toggle]
}

export function shouldSkipConfirm(suppressKey: string | undefined): boolean {
  if (!suppressKey) return false

  return localStorage.getItem(suppressKey) === 'true'
}

export function ConfirmActionDialog({ title, summary, detail, confirmLabel, danger, tone, icon, suppressKey, extra, busy, onConfirm, onCancel }: ConfirmActionDialogProps) {
  const { t } = useI18n()
  const [suppressed, setSuppressed] = useSuppress(suppressKey)
  const shownTone = tone ?? (danger ? 'err' : 'info')
  const ToneIcon = icon ?? TONE_ICON[shownTone]

  return (
    <Modal onClose={onCancel} surfaceClassName="modal modal-sm">
      <div className="modal-head">
        <span className="modal-icon" data-tone={shownTone}><ToneIcon size={18} /></span>
        <h3 className="modal-title">{title}</h3>
      </div>
      <div className="modal-scroll">
        <p>{summary}</p>
        <Disclosure label={t('btn.details')}><p className="ink-3 small">{detail}</p></Disclosure>
        {extra}
        {suppressKey && (
          <label className="dialog-suppress">
            <input type="checkbox" checked={suppressed} onChange={(changeEvent) => setSuppressed(changeEvent.target.checked)} />
            {t('btn.dont_show_again')}
          </label>
        )}
      </div>
      <div className="modal-foot">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>{t('btn.cancel')}</button>
        <button type="button" className={danger ? 'btn btn-danger' : 'btn btn-primary'} disabled={busy} aria-busy={busy || undefined} onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </Modal>
  )
}
