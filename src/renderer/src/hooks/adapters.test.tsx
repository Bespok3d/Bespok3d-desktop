// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { setup } from '../test/harness'
import { makeAdapterInfo } from '../test/fixtures'
import { useCatalog } from '../data/catalog'
import { useAdaptersList, useAdapterViews, useLoadedAdapterSet } from './adapters'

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

function LoadedAdapterCount() {
  const adapters = useLoadedAdapterSet()
  const { refresh } = useCatalog()

  return (
    <>
      <button type="button" onClick={() => refresh()}>refresh</button>
      <p>{adapters ? `${adapters.length} adapters` : 'loading'}</p>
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

describe('the adapter set a screen waits for', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it('reports a failed read even when it carries no message', async () => {
    var logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    var adaptersList = vi.fn().mockRejectedValue(new Error(''))
    setup(<LoadedAdapterCount />, { withCatalog: true, b3d: { printers: { adaptersList } } })

    expect(await screen.findByText('0 adapters')).toBeInTheDocument()
    expect(logged).toHaveBeenCalledWith('[adapters] the adapter list could not be read', '')
  })

  it('reports a failed read and answers with no adapters', async () => {
    var logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    var adaptersList = vi.fn().mockRejectedValue(new Error('unreadable manifest'))
    setup(<LoadedAdapterCount />, { withCatalog: true, b3d: { printers: { adaptersList } } })

    expect(await screen.findByText('0 adapters')).toBeInTheDocument()
    expect(logged).toHaveBeenCalledWith('[adapters] the adapter list could not be read', 'unreadable manifest')
  })

  it('never goes back to loading once it answered, while the lists are asked again', async () => {
    var logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    var adaptersList = vi.fn().mockReturnValue(new Promise(() => undefined)).mockRejectedValueOnce(new Error('unreadable manifest'))
    var { user } = setup(<LoadedAdapterCount />, { withCatalog: true, b3d: { printers: { adaptersList } } })
    await screen.findByText('0 adapters')
    const readsSoFar = adaptersList.mock.calls.length

    await user.click(screen.getByRole('button', { name: 'refresh' }))

    await waitFor(() => expect(adaptersList.mock.calls.length).toBeGreaterThan(readsSoFar))
    expect(screen.getByText('0 adapters')).toBeInTheDocument()
    expect(logged).toHaveBeenCalledTimes(1)
  })

  it('keeps the adapters it read when a later read fails', async () => {
    var logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    var adaptersList = vi.fn().mockRejectedValue(new Error('unreadable manifest')).mockResolvedValueOnce([U1_LISTED])
    var { user } = setup(<LoadedAdapterCount />, { withCatalog: true, b3d: { printers: { adaptersList } } })
    await screen.findByText('1 adapters')

    await user.click(screen.getByRole('button', { name: 'refresh' }))

    await waitFor(() => expect(logged).toHaveBeenCalled())
    expect(screen.getByText('1 adapters')).toBeInTheDocument()
  })
})
