// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { codedRefusal, REFUSAL_CODE_PARAMS, REFUSAL_PREFIX } from '@bespok3d/contract'
import { describe, it, expect } from 'vitest'
import { LOCALE_DATA, makeT } from '../i18n'
import { PLACEMENT_REFUSED_PREFIX } from '../../../main/store/package-refused'
import { codedRefusalText, refusalText } from './refusal-text'

const en = makeT('en')
const italian = makeT('it')

const runasRefusal = codedRefusal(
  'runas_unmapped',
  { plugin: 'webcam-usb', users: ['klipper'] },
  'webcam-usb needs to run a service as the "klipper" user, which this printer does not offer.',
)

describe('codedRefusalText', () => {
  it('writes a printer refusal in the user language, with its plugin and users', () => {
    expect(codedRefusalText(italian, runasRefusal)).toBe(
      italian('refusal.runas_unmapped', { plugin: 'webcam-usb', users: '"klipper"' }),
    )
  })

  it('writes the plural sentence when a plugin needs several users the printer lacks', () => {
    const twoUsers = codedRefusal('runas_unmapped', { plugin: 'webcam-usb', users: ['klipper', 'root'] }, 'needs two users')

    expect(codedRefusalText(en, twoUsers)).toBe(
      'webcam-usb needs to run services as the "klipper", "root" users, which this printer does not offer. '
      + "An update of the printer's adapter may add them.",
    )
  })

  it('finds the refusal behind the marker and the wrapper an error gets on its way to the window', () => {
    const errorMsg = `Error invoking remote method 'store:install': Error: ${PLACEMENT_REFUSED_PREFIX}${runasRefusal}`

    expect(codedRefusalText(en, errorMsg)).toBe(en('refusal.runas_unmapped', { plugin: 'webcam-usb', users: '"klipper"' }))
  })

  it('names the services a busy printer would restart in the user language', () => {
    const busy = codedRefusal('blocked', { actions: ['restart-klipper', 'restart-display'] }, 'busy')

    expect(codedRefusalText(italian, busy)).toBe(
      italian('refusal.blocked', { actions: `Klipper, ${italian('store.blocked_action.display')}` }),
    )
  })

  it('names the side of an incompatible pair in the user language', () => {
    const tooOld = codedRefusal('incompatible_pair', { side: 'jinni', required: '0.3.0', running: '0.2.0' }, 'old')

    expect(codedRefusalText(italian, tooOld)).toBe(
      italian('refusal.incompatible_pair', { side: italian('refusal.side.jinni'), required: '0.3.0', running: '0.2.0' }),
    )
  })

  it('shows the printer English sentence for a code this app does not know', () => {
    const fromNewerPrinter = `${REFUSAL_PREFIX}${JSON.stringify({ code: 'brand_new', params: {}, message: 'A newer reason.' })}`

    expect(codedRefusalText(italian, fromNewerPrinter)).toBe('A newer reason.')
  })

  it('finds nothing in plain text', () => {
    expect(codedRefusalText(en, 'disk full on the printer')).toBeNull()
  })
})

describe('refusalText', () => {
  it('leaves plain text as it is', () => {
    expect(refusalText(en, 'disk full on the printer')).toBe('disk full on the printer')
  })
})

function codesWhoseSentenceMissesItsParams(): string[] {
  return Object.entries(REFUSAL_CODE_PARAMS)
    .filter(([code, paramNames]) => {
      var sentence = LOCALE_DATA['en'][`refusal.${code}`] ?? ''
      var placeholders = [...new Set(sentence.match(/\{\w+\}/g) ?? [])].sort()

      return sentence === '' || placeholders.join() !== paramNames.map((paramName) => `{${paramName}}`).sort().join()
    })
    .map(([code]) => code)
}

describe('the refusal sentences', () => {
  it('give every printer refusal code a sentence that uses exactly its parameters', () => {
    expect(codesWhoseSentenceMissesItsParams()).toEqual([])
  })
})
