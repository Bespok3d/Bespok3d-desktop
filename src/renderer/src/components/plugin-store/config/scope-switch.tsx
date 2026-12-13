// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ScopeChoice } from '../../../data/plugin-vars'
import { useI18n } from '../../../i18n/context'
import cx from '../../../utils/cx'
import type { ScopeProps } from './scope-props'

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
