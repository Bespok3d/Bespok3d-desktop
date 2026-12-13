// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { act, screen } from '@testing-library/react'
import { setup } from '../test/harness'
import { makeAdapterInfo } from '../test/fixtures'
import { networkDeviceOf } from '../data/printerDiscovery'
import en from '../i18n/locales/en.json'
import { FirstRun } from './FirstRun'

const CLOUD_HINT = /Don't see your printer\?/
const U1 = makeAdapterInfo()
const FOUND_U1 = networkDeviceOf({
  id: 'mdns-u1',
  host: 'u1-workshop.local',
  ip: '192.0.2.7',
  model: 'Snapmaker U1',
  vendor: 'Unknown',
  service: '_snapmaker._tcp',
})
const FOUND_TABLET = networkDeviceOf({
  id: 'mdns-tablet',
  host: 'kitchen-tablet.local',
  ip: '192.0.2.8',
  model: 'Network device',
  vendor: 'Unknown',
  service: '_http._tcp',
})
const NO_ACTION = vi.fn()

function renderFirstRun(adaptersList: () => Promise<AdapterInfo[]>, discovered = [FOUND_U1]) {
  return setup(
    <FirstRun discovered={discovered} onOpenAdd={NO_ACTION} onOpenManual={NO_ACTION} onRescan={NO_ACTION} />,
    { withCatalog: true, b3d: { printers: { adaptersList } } }
  )
}

function adaptersArrivingLater() {
  var arrival = { resolve: function notYet(_adapters: AdapterInfo[]) {} }
  var promise = new Promise<AdapterInfo[]>(function holdResolve(resolve) { arrival.resolve = resolve })

  return { promise, arrival }
}

describe('First Run while the adapters load', () => {
  it('says neither "no printer found" nor hides the printer before the adapters arrive', async () => {
    var pendingAdapters = adaptersArrivingLater()
    var { container } = renderFirstRun(() => pendingAdapters.promise)

    expect(container.querySelector('.panel-spinner')).toBeInTheDocument()
    expect(screen.queryByText(CLOUD_HINT)).not.toBeInTheDocument()
    expect(screen.queryByText(/Show all \d+ devices/)).not.toBeInTheDocument()

    await act(async () => pendingAdapters.arrival.resolve([U1]))

    expect(await screen.findByText('u1-workshop.local')).toBeInTheDocument()
    expect(container.querySelector('.panel-spinner')).not.toBeInTheDocument()
  })

  it('shows the hint once the adapters arrive and no device is a printer', async () => {
    renderFirstRun(() => Promise.resolve([]), [FOUND_TABLET])

    expect(await screen.findByText(CLOUD_HINT)).toBeInTheDocument()
  })
})

describe('First Run when the adapter list cannot be read', () => {
  it('says so on screen with a Retry that reads the list again', async () => {
    var logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    var adaptersList = vi.fn().mockRejectedValue(new Error('unreadable manifest'))
    var { user } = renderFirstRun(adaptersList)

    expect(await screen.findByText('The adapter list could not be read.')).toBeInTheDocument()
    expect(logged).toHaveBeenCalledWith('[adapters] the adapter list could not be read', 'unreadable manifest')

    adaptersList.mockResolvedValue([U1])
    await user.click(screen.getByRole('button', { name: en['btn.retry'] }))

    expect(await screen.findByText('u1-workshop.local')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
