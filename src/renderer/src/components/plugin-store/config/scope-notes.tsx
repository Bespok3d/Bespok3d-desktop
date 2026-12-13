// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useI18n } from '../../../i18n/context'
import type { ScopeProps } from './scope-props'

// The words under the switch: what the next save does when the choice differs from the manifest hint.
export function ScopeNotes({ field, scope, note }: Pick<ScopeProps, 'field' | 'scope' | 'note'>) {
  const { t } = useI18n()
  const flipNote = scope !== field.scope && t(scope === 'printer' ? 'store.scope_note_printer' : 'store.scope_note_global')
  if (!flipNote && !note) return null

  return (
    <>
      {flipNote && <span className="ink-3 small">{flipNote}</span>}
      {note && <span className="ink-3 small">{note}</span>}
    </>
  )
}
