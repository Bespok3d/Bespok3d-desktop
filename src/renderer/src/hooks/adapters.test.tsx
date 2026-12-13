// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { setup } from '../test/harness'
import { makeAdapterInfo } from '../test/fixtures'
import { useCatalog } from '../data/catalog'
import { useAdaptersList, useAdapterViews, useListedAdapters } from './adapters'

const U1_LISTED = makeAdapterInfo({ version: '1.2.0' })
const U1_UPDATED = makeAdapterInfo({ version: '1.3.0' })
const KLIPPER_NEW = makeAdapterInfo({ id: 'sim-klipper', title: 'Simulated Klipper printer', version: '1.0.0' })

function AdapterScreen() {
  const adapters = useAdaptersList()

  return <ul>{adapters.map((adapter) => <li key={adapter.id}>{`${adapter.title} ${adapter.version}`}</li>)}</ul>
}

function PrinterCardTitles() {
  const { titles } = useAdapterViews()
  const { refresh } = useCatalog()

  return (
    <>
      <button type="button" onClick={() => refresh()}>refresh</button>
      <p>{Object.values(titles).join(', ')}</p>
    </>
  )
}

// What the app holds at each re-read of its adapters, the last one standing for every re-read after it.
// Two catalog reads that finish together are re-read once, so a test counts reads, not re-reads.
function adaptersAfterReads(...afterEachRead: ReturnType<typeof makeAdapterInfo>[][]) {
  var adaptersList = vi.fn().mockResolvedValue(afterEachRead.at(-1))
  afterEachRead.forEach((adapters) => adaptersList.mockResolvedValueOnce(adapters))

  return adaptersList
}

describe('the adapter screens follow the lists', () => {
  it('asks the lists again when an adapter screen opens, and shows what they brought', async () => {
    var adaptersList = adaptersAfterReads([U1_LISTED], [U1_UPDATED, KLIPPER_NEW])
    var { b3d } = setup(<AdapterScreen />, { withCatalog: true, b3d: { printers: { adaptersList } } })

    expect(await screen.findByText('Simulated Klipper printer 1.0.0')).toBeInTheDocument()
    expect(screen.getByText('Snapmaker U1 1.3.0')).toBeInTheDocument()
    expect(b3d.registry.catalog).toHaveBeenCalledTimes(2)
  })

  it('reads the adapters again after a store refresh, so a pulled version goes back', async () => {
    var adaptersList = adaptersAfterReads([U1_UPDATED, KLIPPER_NEW], [U1_UPDATED, KLIPPER_NEW], [KLIPPER_NEW])
    var { user } = setup(<PrinterCardTitles />, { withCatalog: true, b3d: { printers: { adaptersList } } })
    await screen.findByText('Snapmaker U1, Simulated Klipper printer')

    await user.click(screen.getByRole('button', { name: 'refresh' }))

    await waitFor(() => expect(screen.getByText('Simulated Klipper printer')).toBeInTheDocument())
  })
})

function ListedAdapterCount() {
  const adapters = useListedAdapters()

  return <p>{adapters === null ? 'not read' : `${adapters.length} adapters`}</p>
}

describe('an adapter list that could not be read', () => {
  it('reads as no adapters loaded, so the screen says so instead of waiting forever', async () => {
    var adaptersList = vi.fn().mockRejectedValue(new Error('adapters unreadable'))
    setup(<ListedAdapterCount />, { withCatalog: true, b3d: { printers: { adaptersList } } })

    expect(await screen.findByText('0 adapters')).toBeInTheDocument()
  })
})
