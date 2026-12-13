// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useI18n } from '../../../i18n/context'
import { IconB3File } from '../../../design-system/icons'

// A version built from a .b3 file on this machine, not served by any list.
export function LocalBadge() {
  const { t } = useI18n()

  return (
    <span className="local-badge">
      <IconB3File />
      {t('store.local_source')}
    </span>
  )
}
