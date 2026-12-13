// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { appRefusalOf } from '../../../main/store/app-refusals'
import { PACKAGE_REFUSED_PREFIX, textAfterMarker } from '../../../main/store/package-refused'
import type { TFunction } from '../i18n'

// The printer's sentence for a setting value it will not write into a config file. The printer quotes
// the setting's name the way Python prints a string, so either quote can stand around it.
const UNSAFE_SETTING_VALUE = /Variable (['"])(.+?)\1 allows only letters, numbers, spaces, and \. , - : \/ _ @\. Got: /

function unsafeSettingText(t: TFunction, failure: string): string | null {
  const settingName = UNSAFE_SETTING_VALUE.exec(failure)?.[2]

  return settingName === undefined ? null : t('failure.unsafe_setting_value', { setting: settingName })
}

// A refusal the app wrote, in the user's language; null for any other text. The refusal is found after
// its marker when one is there (Electron's IPC wrapping or a dependency's name can stand in front of
// it), and is otherwise the whole text, as an install log or a batch result carries it.
export function appWrittenRefusalInUserWords(t: TFunction, text: string): string | null {
  const refusal = appRefusalOf(textAfterMarker(PACKAGE_REFUSED_PREFIX, text) ?? text)

  return refusal ? t(`refusal.app.${refusal.id}`, refusal.params) : null
}

// A refusal the app wrote, or the printer's unsafe-value sentence, in the user's language; null for any
// other failure, which the caller shows as it came.
export function appRefusalInUserWords(t: TFunction, failure: string): string | null {
  return appWrittenRefusalInUserWords(t, failure) ?? unsafeSettingText(t, failure)
}
