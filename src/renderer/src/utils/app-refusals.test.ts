// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { makeT } from '../i18n'
import { appRefusalInUserWords } from './app-refusals'
import { printerSettingsUnreadMessage } from '../../../main/store/settings-unread'
import { appRefusalText } from '../../../main/store/app-refusals'

const french = makeT('fr')
const REFUSAL = 'the package served for "camera" is version 1.0.0, older than the listed 1.2.0, so it was not installed'
const IN_FRENCH = 'Le paquet envoyé pour « camera » est en version 1.0.0, plus ancienne que la version annoncée 1.2.0, il n\'a donc pas été installé.'

describe('appRefusalInUserWords', () => {
  it('says a refusal that crossed from the main process in the user language', () => {
    const failure = `Error invoking remote method 'store:install': Error: PACKAGE_REFUSED: ${REFUSAL}`

    expect(appRefusalInUserWords(french, failure)).toBe(IN_FRENCH)
  })

  it('says a refusal an install log carries without its marker in the user language', () => {
    expect(appRefusalInUserWords(french, REFUSAL)).toBe(IN_FRENCH)
  })

  it('says an adapter refusal in the user language', () => {
    const failure = 'PACKAGE_REFUSED: the adapter "u1" is not signed by the Bespok3d key, so it was not loaded'

    expect(appRefusalInUserWords(french, failure)).toBe('L\'adaptateur « u1 » n\'est pas signé avec la clé Bespok3d, il n\'a donc pas été chargé.')
  })

  it('says the printer refusal of an unsafe setting value in the user language', () => {
    const failure = 'Variable \'wifi_name\' allows only letters, numbers, spaces, and . , - : / _ @. Got: \'a;b\''

    expect(appRefusalInUserWords(french, failure)).toBe('L\'imprimante a refusé la valeur du réglage « wifi_name ». Utilisez seulement des lettres, des chiffres, des espaces et . , - : / _ @, puis réessayez.')
  })

  it('says a plugin stopped because the printer would not say its settings, over the timeout it quotes', () => {
    const failure = `Error invoking remote method 'store:install': Error: ${printerSettingsUnreadMessage('camera', 'connect ETIMEDOUT 192.0.2.51:7130')}`

    expect(appRefusalInUserWords(french, failure)).toBe(french('failure.printer_settings_unread', { plugin: 'camera' }))
  })

  it('says a plugin waited on a dependency it cannot name in the user language', () => {
    expect(appRefusalInUserWords(french, appRefusalText('dependency_unnamed', {}))).toBe(
      'Non installé, car un plugin dont il a besoin n\'a pas été installé non plus.',
    )
  })

  it('leaves any other failure to the caller', () => {
    expect(appRefusalInUserWords(french, 'connect ETIMEDOUT 192.168.1.5:22')).toBeNull()
  })
})
