// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import { useI18n } from '../../../../i18n/context'
import { Explainer } from '../../../common/content/Explainer'
import { Button } from '../../../common/Button'
import { IconBox } from '../../../../design-system/icons'
import { Modal } from '../../../common/overlay/Modal'

export interface LocalRemoveContext {
  printers: { id: string; nick: string }[]
  hasOtherSource: boolean
}

// The explained, multi-action removal of a sideloaded package. When it is installed on printer(s) the
// user decides whether to also uninstall it there; the Explainer spells out the consequence of keeping
// it (switch to another source if one exists, else uninstall-only).
// While the removal runs the dialog cannot be closed, so its outcome always has a place to land.
export function LocalRemoveDialog({ pluginTitle, context, removing, onRemove, onCancel }: {
  pluginTitle: string
  context: LocalRemoveContext
  removing: boolean
  onRemove: (uninstallFrom: string[]) => void
  onCancel: () => void
}) {
  const { t } = useI18n()
  const [alsoFromPrinters, setAlsoFromPrinters] = useState(false)
  const installed = context.printers.length > 0
  const printerIds = context.printers.map((printer) => printer.id)
  const printerNames = context.printers.map((printer) => printer.nick).join(', ')
  function removeFromPrinters() {
    setAlsoFromPrinters(true)
    onRemove(printerIds)
  }
  const keepDetail = context.hasOtherSource ? t('store.local_remove.keep_switch') : t('store.local_remove.keep_orphan')

  return (
    <Modal onClose={onCancel} dismissable={!removing} surfaceClassName="modal modal-sm">
      <div className="modal-head">
        <span className="modal-icon" data-tone="info"><IconBox size={18} /></span>
        <h3 className="modal-title">{t('store.local_remove.title', { plugin: pluginTitle })}</h3>
      </div>
      {installed && (
        <div className="modal-scroll">
          <p><Explainer brief={t('store.local_remove.installed_on', { printers: printerNames })} detail={keepDetail} /></p>
        </div>
      )}
      <div className="modal-foot">
        <Button variant="ghost" disabled={removing} onClick={onCancel}>{t('btn.cancel')}</Button>
        {installed && (
          <Button variant="outline" busy={removing && !alsoFromPrinters} disabled={removing} onClick={() => onRemove([])}>
            {t('store.local_remove.keep')}
          </Button>
        )}
        <Button variant="danger" busy={removing && (alsoFromPrinters || !installed)} disabled={removing} onClick={installed ? removeFromPrinters : () => onRemove([])}>
          {installed ? t('store.local_remove.remove_all') : t('btn.remove')}
        </Button>
      </div>
    </Modal>
  )
}
