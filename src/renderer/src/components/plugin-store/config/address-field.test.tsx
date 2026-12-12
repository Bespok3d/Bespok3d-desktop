// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import type { ReactElement } from 'react'
import { act, screen } from '@testing-library/react'
import { setup } from '../../../test/harness'
import type { B3dOverrides } from '../../../test/b3d-mock'
import { makeT } from '../../../i18n'
import type { PluginConfigField } from '../../../data/types'
import { AddressField } from './address-field'
import { AddressCheckPrinterContext } from './address-check-printer'

const en = makeT('en')

const hostField: PluginConfigField = { key: 'PANDA_HOST', label: 'Host', type: 'address', scope: 'global' }

const SELECTED_PRINTER = 'printer-1'

// The address is asked as soon as it stops changing, so a test waits out that pause instead of
// leaving the field.
async function afterTypingPause(): Promise<void> {
  await act(async () => { await new Promise((settled) => setTimeout(settled, 700)) })
}

// Leaving the field is what tidies a pasted link down to the host and port.
async function leaveField(user: ReturnType<typeof setup>['user']): Promise<void> {
  await user.click(screen.getByRole('textbox'))
  await user.tab()
}

function printerAnswers(httpCode: number | null) {
  return vi.fn().mockResolvedValue({ asked: true, httpCode })
}

function fieldWith(address: string, onChange = vi.fn()) {
  return <AddressField field={hostField} value={address} onChange={onChange} />
}

function setupForPrinter(field: ReactElement, b3d: B3dOverrides) {
  return setup(
    <AddressCheckPrinterContext.Provider value={SELECTED_PRINTER}>{field}</AddressCheckPrinterContext.Provider>,
    { b3d },
  )
}

describe('AddressField', () => {
  it('turns a pasted browser link into the host and port when the field is left', async () => {
    var onChange = vi.fn()
    var { user } = setupForPrinter(
      fieldWith('http://192.168.1.50:8000/spoolman/', onChange),
      { net: { askPrinterToReach: printerAnswers(200) } },
    )

    await leaveField(user)

    expect(onChange).toHaveBeenCalledWith('192.168.1.50:8000')
  })

  it('asks the printer for the host and port as soon as they stand still', async () => {
    var askPrinterToReach = printerAnswers(200)
    var { container } = setupForPrinter(fieldWith('192.0.2.50:8000'), { net: { askPrinterToReach } })

    await afterTypingPause()

    expect(askPrinterToReach).toHaveBeenCalledWith(SELECTED_PRINTER, 'http://192.0.2.50:8000')
    expect(container.querySelector('.config-reach-ok')?.textContent).toBe(en('store.address_reachable_printer'))
  })

  it('asks a bare host on the web port, the way the plugin will reach it', async () => {
    var askPrinterToReach = printerAnswers(200)
    setupForPrinter(fieldWith('192.0.2.50'), { net: { askPrinterToReach } })

    await afterTypingPause()

    expect(askPrinterToReach).toHaveBeenCalledWith(SELECTED_PRINTER, 'http://192.0.2.50:80')
  })

  it('warns, never blocks, when a name only this computer knows does not answer the printer', async () => {
    var { container } = setupForPrinter(
      fieldWith('PandaBreath.local'),
      { net: { askPrinterToReach: printerAnswers(null) } },
    )

    await afterTypingPause()

    expect(container.querySelector('.config-reach-warn')?.textContent).toBe(en('store.address_unreachable_printer'))
    expect(container.querySelector('.config-error')).toBeNull()
  })

  it('says the printer could not be asked when there is no printer to ask', async () => {
    var askPrinterToReach = printerAnswers(200)
    var { container } = setup(fieldWith('192.0.2.50:8000'), { b3d: { net: { askPrinterToReach } } })

    await afterTypingPause()

    expect(askPrinterToReach).not.toHaveBeenCalled()
    expect(container.querySelector('.config-reach-warn')?.textContent).toBe(en('store.address_printer_unasked'))
  })

  it('names an unusable address and never asks the printer about it', async () => {
    var askPrinterToReach = printerAnswers(200)
    var { container } = setupForPrinter(fieldWith('my panda breath'), { net: { askPrinterToReach } })

    await afterTypingPause()

    expect(container.querySelector('.config-error')?.textContent).toBe(en('store.address_unusable'))
    expect(askPrinterToReach).not.toHaveBeenCalled()
  })
})
