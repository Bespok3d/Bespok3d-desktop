// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { codedRefusal, missingSettingBatchReason } from '@bespok3d/contract'
import { describe, it, expect } from 'vitest'
import { makeT } from '../../i18n'
import { diagnosisText } from './diagnosis'
import { printerSettingsUnreadMessage } from '../../../../main/store/settings-unread'

const en = makeT('en')

describe('diagnosisText', () => {
  // Bespok3d-desktop#77: a batch row refused for a setting with no value showed the daemon's raw words.
  it('names the settings a plugin in a batch needs a value for, read from the printer code', () => {
    const reason = missingSettingBatchReason(['PANDA_HOST', 'API_KEY'])

    expect(diagnosisText(en, reason)).toBe(en('diagnosis.missing_setting', { settings: 'PANDA_HOST, API_KEY' }))
  })

  it('keeps a setting name holding a comma whole', () => {
    expect(diagnosisText(en, missingSettingBatchReason(['A, B']))).toBe(en('diagnosis.missing_setting', { settings: 'A, B' }))
  })

  it('never reads the settings out of an English sentence', () => {
    const sentence = 'install error: MissingSettingError: panda-breath needs a value for: PANDA_HOST'

    expect(diagnosisText(en, sentence)).toBe(sentence)
  })

  it('writes a printer refusal in the user language', () => {
    const reason = codedRefusal('dependency_not_installed', { plugin: 'spoolman' }, 'not installed because "spoolman", which it needs, was not installed either')

    expect(diagnosisText(en, reason)).toBe(en('refusal.dependency_not_installed', { plugin: 'spoolman' }))
  })

  it('says a plugin the printer did not have was not installed', () => {
    expect(diagnosisText(en, 'not installed')).toBe(en('diagnosis.not_installed'))
  })

  it('says a refusal the app wrote for a plugin of the batch in the user language', () => {
    const french = makeT('fr')
    const refusal = 'the package for "camera" is not a readable .b3 archive, so it was not installed'

    expect(diagnosisText(french, refusal)).toBe('Le paquet de « camera » n\'est pas un paquet Bespok3d lisible, il n\'a donc pas été installé.')
  })

  it('says a plugin of the batch the printer would not say the settings of in the user language', () => {
    const french = makeT('fr')

    expect(diagnosisText(french, printerSettingsUnreadMessage('camera', 'printer unreachable'))).toBe(french('failure.printer_settings_unread', { plugin: 'camera' }))
  })

  it('keeps a reason it does not know as the printer wrote it', () => {
    expect(diagnosisText(en, 'install error: OSError: disk full')).toBe('install error: OSError: disk full')
  })
})
