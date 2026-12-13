// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PluginConfigField } from '../../../data/types'
import type { ScopeChoice } from '../../../data/plugin-vars'
import { useI18n } from '../../../i18n/context'
import cx from '../../../utils/cx'

// The per-field scope choice: shared across the fleet, or this printer's own value. Always visible
// wherever scope applies (a control that appears and disappears reads as a bug); a choice that
// cannot be made right now is DISABLED via disabledChoice and explained by the caller (a section
// note or the `note` prop). The flip microcopy appears when the choice differs from the manifest
// hint, saying what the next save will do with the value. Shared by the detail panel's config
// rows, the batch capture, and the Settings defaults pane.
type ScopeProps = {
  field: PluginConfigField
  scope: ScopeChoice
  onScopeChange: (fieldKey: string, choice: ScopeChoice) => void
  disabledChoice?: ScopeChoice
  note?: string
}

function ScopeChoiceButton({ choice, label, scope, disabled, onPick }: {
  choice: ScopeChoice; label: string; scope: ScopeChoice; disabled: boolean; onPick: (choice: ScopeChoice) => void
}) {
  return (
    <button
      type="button"
      className={cx('seg-btn', scope === choice && 'active')}
      aria-pressed={scope === choice}
      disabled={disabled}
      onClick={() => onPick(choice)}
    >
      {label}
    </button>
  )
}

// The two-button switch on its own, small enough to sit in a field's label row.
export function ScopeSwitch({ field, scope, onScopeChange, disabledChoice }: Omit<ScopeProps, 'note'>) {
  const { t } = useI18n()

  return (
    <div className="seg seg-sm" role="group" aria-label={t('panel.config.scope')}>
      <ScopeChoiceButton
        choice="printer" label={t('panel.config.scope.printer')} scope={scope}
        disabled={disabledChoice === 'printer'} onPick={(choice) => onScopeChange(field.key, choice)}
      />
      <ScopeChoiceButton
        choice="global" label={t('panel.config.scope.all')} scope={scope}
        disabled={disabledChoice === 'global'} onPick={(choice) => onScopeChange(field.key, choice)}
      />
    </div>
  )
}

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

export function ScopeControl(props: ScopeProps) {
  return (
    <div className="cfg-label-row">
      <ScopeSwitch {...props} />
      <ScopeNotes field={props.field} scope={props.scope} note={props.note} />
    </div>
  )
}
