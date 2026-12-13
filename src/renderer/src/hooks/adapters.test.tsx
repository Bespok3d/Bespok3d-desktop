// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { useEffect, useState } from 'react'
import { afterEach, describe, it, expect, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { setup } from '../test/harness'
import { makeAdapterInfo } from '../test/fixtures'
import { useCatalog } from '../data/catalog'
import { useAdapterListRead, useAdapterSet, useAdaptersList, useAdapterViews, type AdapterListRead } from './adapters'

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

function AdapterListState({ adapters, failed }: AdapterListRead): string {
  if (adapters) return `${adapters.length} adapters`

  return failed ? 'failed' : 'loading'
}

function LoadedAdapterCount() {
  const adapterListRead = useAdapterListRead()
  const { refresh } = useCatalog()

  return (
    <>
      <button type="button" onClick={() => refresh()}>refresh</button>
      <button type="button" onClick={adapterListRead.retry}>retry</button>
      <p><AdapterListState {...adapterListRead} /></p>
    </>
  )
}

function AdapterSetWatcher({ onAdapterSetChange }: { onAdapterSetChange: () => void }) {
  const adapters = useAdapterSet()
  const [renderCount, setRenderCount] = useState(0)
  useEffect(onAdapterSetChange, [adapters, onAdapterSetChange])

  return <button type="button" onClick={() => setRenderCount(renderCount + 1)}>{`render ${renderCount}`}</button>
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

    expect(await screen.findByText('failed')).toBeInTheDocument()
    await waitFor(() => expect(logged).toHaveBeenCalledWith('[adapters] the adapter list could not be read', ''))
  })

  it('reports a failed read and says it failed, rather than answering with no adapters', async () => {
    var logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    var adaptersList = vi.fn().mockRejectedValue(new Error('unreadable manifest'))
    setup(<LoadedAdapterCount />, { withCatalog: true, b3d: { printers: { adaptersList } } })

    expect(await screen.findByText('failed')).toBeInTheDocument()
    await waitFor(() => expect(logged).toHaveBeenCalledWith('[adapters] the adapter list could not be read', 'unreadable manifest'))
  })

  it('reads the list again on retry and shows what it brought', async () => {
    var logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    var adaptersList = vi.fn().mockResolvedValue([U1_LISTED]).mockRejectedValueOnce(new Error('unreadable manifest'))
    var { user } = setup(<LoadedAdapterCount />, { b3d: { printers: { adaptersList } } })
    await screen.findByText('failed')
    expect(logged).toHaveBeenCalledWith('[adapters] the adapter list could not be read', 'unreadable manifest')

    await user.click(screen.getByRole('button', { name: 'retry' }))

    expect(await screen.findByText('1 adapters')).toBeInTheDocument()
  })

  it('waits again, rather than showing the old failure, while a failed read is asked again', async () => {
    var logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    var adaptersList = vi.fn().mockReturnValue(new Promise(() => undefined)).mockRejectedValueOnce(new Error('unreadable manifest'))
    var { user } = setup(<LoadedAdapterCount />, { b3d: { printers: { adaptersList } } })
    await screen.findByText('failed')
    expect(logged).toHaveBeenCalledWith('[adapters] the adapter list could not be read', 'unreadable manifest')

    await user.click(screen.getByRole('button', { name: 'retry' }))

    expect(await screen.findByText('loading')).toBeInTheDocument()
  })

  it('hands the same empty set to every render while the list loads', async () => {
    var onAdapterSetChange = vi.fn()
    var adaptersList = vi.fn().mockReturnValue(new Promise(() => undefined))
    var { user } = setup(<AdapterSetWatcher onAdapterSetChange={onAdapterSetChange} />, { b3d: { printers: { adaptersList } } })

    await user.click(screen.getByRole('button', { name: 'render 0' }))

    expect(await screen.findByRole('button', { name: 'render 1' })).toBeInTheDocument()
    expect(onAdapterSetChange).toHaveBeenCalledTimes(1)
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
