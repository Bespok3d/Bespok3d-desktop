// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { act, screen } from '@testing-library/react'
import { setup } from '../test/harness'
import { makeAdapterInfo } from '../test/fixtures'
import { networkDeviceOf } from '../data/printerDiscovery'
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
const NO_ACTION = vi.fn()

function renderFirstRun(adaptersList: () => Promise<AdapterInfo[]>) {
  return setup(
    <FirstRun discovered={[FOUND_U1]} onOpenAdd={NO_ACTION} onOpenManual={NO_ACTION} onRescan={NO_ACTION} />,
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

  it('shows the hint once the adapters arrive and none of them claims a device', async () => {
    renderFirstRun(() => Promise.resolve([]))

    expect(await screen.findByText(CLOUD_HINT)).toBeInTheDocument()
  })
})
