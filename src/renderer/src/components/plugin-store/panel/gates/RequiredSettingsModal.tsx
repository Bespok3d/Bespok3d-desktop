// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import type { PluginConfigField } from '../../../../data/types'
import { useI18n } from '../../../../i18n/context'
import { Button } from '../../../common/Button'
import { Modal } from '../../../common/overlay/Modal'
import { PluginCategoryIcon } from '../../PluginCategoryIcon'
import { FieldInput } from '../../config/config-form'

interface RequiredSettingsModalProps {
  pluginTitle: string
  category: string
  fields: PluginConfigField[]
  saved?: Record<string, string>
  onSubmit: (values: Record<string, string>) => void
  onCancel: () => void
}

function hasEmptyRequired(required: PluginConfigField[], values: Record<string, string>): boolean {
  return required.some((field) => !values[field.key])
}

// The settings an install cannot go without, asked for before it starts, so the card and the panel
// never send an install the printer would refuse for a missing value.
export function RequiredSettingsModal({ pluginTitle, category, fields, saved, onSubmit, onCancel }: RequiredSettingsModalProps) {
  const { t } = useI18n()
  const required = fields.filter((field) => field.required)
  const [values, setValues] = useState<Record<string, string>>(saved ?? {})
  function submit(event: { preventDefault: () => void }) {
    event.preventDefault()
    onSubmit(values)
  }

  return (
    <Modal onClose={onCancel} surfaceClassName="modal modal-sm">
      <div className="modal-head">
        <PluginCategoryIcon category={category} size={24} />
        <div>
          <h3 className="modal-title">{t('gate.settings.title', { name: pluginTitle })}</h3>
          <p className="ink-3 small">{t('gate.settings.hint')}</p>
        </div>
      </div>
      <form className="modal-scroll cfg-form" id="required-settings" onSubmit={submit}>
        {required.map((field) => (
          <div key={field.key} className="cfg-field">
            <div className="cfg-label-row">
              <label className="cfg-label">{field.label}<span className="req" aria-hidden="true"> *</span></label>
            </div>
            <FieldInput field={field} value={values[field.key] ?? ''} formValues={values} onChange={(next) => setValues({ ...values, [field.key]: next })} />
            {field.hint && <span className="ink-3 small">{field.hint}</span>}
          </div>
        ))}
      </form>
      <div className="modal-foot">
        <Button variant="ghost" onClick={onCancel}>{t('btn.cancel')}</Button>
        <Button type="submit" form="required-settings" variant="primary" disabled={hasEmptyRequired(required, values)}>{t('gate.settings.install')}</Button>
      </div>
    </Modal>
  )
}
