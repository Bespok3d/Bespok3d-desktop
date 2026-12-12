// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { installB3d } from '../../../test/b3d-mock'
import { reachFromPrinter } from './printer-reach'

const SELECTED_PRINTER = 'printer-1'

function printerAnswers(answer: { asked: boolean; httpCode?: number | null }) {
  var askPrinterToReach = vi.fn().mockResolvedValue(answer)
  installB3d({ net: { askPrinterToReach } })

  return askPrinterToReach
}

describe('reachFromPrinter', () => {
  it('never asks about something that is not an address', async () => {
    var askPrinterToReach = printerAnswers({ asked: true, httpCode: 200 })

    expect(await reachFromPrinter(null, SELECTED_PRINTER)).toBeNull()
    expect(askPrinterToReach).not.toHaveBeenCalled()
  })

  it('knows nothing when there is no printer to ask', async () => {
    var askPrinterToReach = printerAnswers({ asked: true, httpCode: 200 })

    expect(await reachFromPrinter('http://host:80')).toEqual({ address: 'http://host:80', answered: false, unasked: true })
    expect(askPrinterToReach).not.toHaveBeenCalled()
  })

  it('knows nothing when the printer could not be asked', async () => {
    printerAnswers({ asked: false })

    expect(await reachFromPrinter('http://host:80', SELECTED_PRINTER))
      .toEqual({ address: 'http://host:80', answered: false, unasked: true })
  })

  it('asks the printer about exactly the web address it is given', async () => {
    var askPrinterToReach = printerAnswers({ asked: true, httpCode: 200 })

    await reachFromPrinter('http://host:8080', SELECTED_PRINTER)

    expect(askPrinterToReach).toHaveBeenCalledWith(SELECTED_PRINTER, 'http://host:8080')
  })

  it('says nothing answered when the printer got no answer at all', async () => {
    printerAnswers({ asked: true, httpCode: null })

    expect(await reachFromPrinter('http://host:80', SELECTED_PRINTER)).toEqual({ address: 'http://host:80', answered: false })
  })

  it('counts a redirect as an answer', async () => {
    printerAnswers({ asked: true, httpCode: 302 })

    expect(await reachFromPrinter('http://host:80', SELECTED_PRINTER))
      .toEqual({ address: 'http://host:80', answered: true, httpCode: 302 })
  })

  it('keeps an error code so it can be shown', async () => {
    printerAnswers({ asked: true, httpCode: 404 })

    expect(await reachFromPrinter('http://host:80', SELECTED_PRINTER))
      .toEqual({ address: 'http://host:80', answered: false, httpCode: 404 })
  })
})
