// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { batchReasonMissingSettings } from '@bespok3d/contract'
import type { TFunction } from '../../i18n'
import { appRefusalInUserWords } from '../../utils/app-refusals'
import { codedRefusalText } from '../../utils/refusal-text'

// What the daemon says for a plugin picked for removal that is not on the printer.
export const NOT_INSTALLED_REASON = 'not installed'

// The user-facing text for a machine diagnosis the printer emitted about a batch: the reason a safety
// net fixer gives for a plugin it disabled, the kind of unreadable the printer found in a plugin it
// could not account for, and the settings a plugin was refused for having no value. All are TOKENS the
// daemon and jinni emit for the client to localize (ADR-0037); other fixers still carry a
// daemon-authored reason string, or a coded printer refusal. A known token is localized, and so is a
// refusal the app itself wrote; anything else (a prose reason, or a newer daemon's unknown token)
// forward-degrades to itself, so what the printer said is never blank and is never dropped for being
// newer than this app.
export function diagnosisText(t: TFunction, diagnosis: string): string {
  if (diagnosis === 'broker-down') return t('diagnosis.broker_down')
  if (diagnosis === NOT_INSTALLED_REASON) return t('diagnosis.not_installed')
  if (diagnosis === 'manifest-unreadable') return t('diagnosis.manifest_unreadable')
  const settings = batchReasonMissingSettings(diagnosis)
  if (settings) return t('diagnosis.missing_setting', { settings: settings.join(', ') })

  return codedRefusalText(t, diagnosis) ?? appRefusalInUserWords(t, diagnosis) ?? diagnosis
}
