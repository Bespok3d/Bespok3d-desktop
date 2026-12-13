// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PluginConfigField } from '../../../data/types'
import { useI18n } from '../../../i18n/context'

// The "good news" of an update: the settings its new version added that the user may leave as they
// come. Named, so the user knows what to look for, and told the defaults are fine, so it never reads
// as a step they must get through.
export function NewSettingsNote({ fields }: { fields: PluginConfigField[] }) {
  const { t } = useI18n()
  if (fields.length === 0) return null

  return (
    <div className="inline-note" data-tone="info" role="note">
      <span>
        <strong>{t('store.new_settings_title')}</strong>{' '}
        {t('store.new_settings_body', { settings: fields.map((field) => field.label).join(', ') })}
      </span>
    </div>
  )
}
