// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useI18n } from '../../../../i18n/context'
import { Toggle } from '../../../common/Toggle'

// The per-plugin "Update automatically" switch. It only records the choice; the updates themselves
// run elsewhere, on this plugin's channel and never during a print.
export function AutoUpdateRow({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const { t } = useI18n()

  return (
    <div className="settings-row panel-auto">
      <div className="settings-row-text">
        <span className="settings-row-label">{t('panel.auto.label')}</span>
        <span className="settings-row-hint">{t('panel.auto.hint')}</span>
      </div>
      <Toggle on={on} onChange={onChange} ariaLabel={t('panel.auto.label')} />
    </div>
  )
}
