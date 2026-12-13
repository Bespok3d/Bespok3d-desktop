// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { makeAdapterInfo } from '../../test/fixtures'
import { useAddPrinterForm } from './useAddPrinterForm'
import type { NetworkDevice } from '../../data/printerDiscovery'

function voron(): NetworkDevice {
  return { id: 'v-1', host: 'voron.local', ip: '192.0.2.7', model: 'Voron 2.4', vendor: 'DIY', service: '_klipper._tcp', services: ['_klipper._tcp'] }
}

// What a stock MainsailOS image puts on the wire: no vendor, no model, and a hostname that names the
// distribution rather than the printer. It is the shape the klipper-linux bench runs on.
function mainsailOs(): NetworkDevice {
  return { id: 'm-1', host: 'mainsailos.local', ip: '10.0.0.8', model: 'Network device', vendor: 'Unknown', service: '_moonraker._tcp', services: ['_moonraker._tcp'] }
}

function threeAdapters(): AdapterInfo[] {
  return [
    makeAdapterInfo(),
    makeAdapterInfo({ id: 'voron-24', title: 'Voron 2.4', vendor: 'Voron Design', discovery: [{ model: 'voron 2.4' }] }),
    makeAdapterInfo({ id: 'klipper-generic', title: 'Klipper: generic', vendor: 'Bespok3d', discovery: [{ service: 'moonraker' }, { service: 'klipper' }] }),
  ]
}

function acmeX1(): NetworkDevice {
  return { id: 'a-1', host: 'acme.local', ip: '192.0.2.9', model: 'Acme X1', vendor: 'Acme', service: '_moonraker._tcp', services: ['_moonraker._tcp'] }
}

// Picking a device pre-fills the adapter field from the discovery rules each adapter's manifest
// carries. Its own group: the rest of the form does not take part in it.
describe('useAddPrinterForm adapter pre-selection', () => {
  it('matches the adapter from a picked device', () => {
    const { result } = renderHook(() => useAddPrinterForm('scan', undefined, [voron()], threeAdapters()))
    expect(result.current.adapterId).toBe('')

    act(() => result.current.setPicked(voron()))

    expect(result.current.adapterId).toBe('voron-24')
  })

  // The app knows nothing about this printer kind: only the adapter's own rule names it.
  it('pre-selects an adapter the app has never heard of, from its own discovery rule', () => {
    const adapters = [...threeAdapters(), makeAdapterInfo({ id: 'acme-x1', title: 'Acme X1', vendor: 'Acme', discovery: [{ model: 'acme' }] })]
    const { result } = renderHook(() => useAddPrinterForm('scan', undefined, [acmeX1()], adapters))

    act(() => result.current.setPicked(acmeX1()))

    expect(result.current.adapterId).toBe('acme-x1')
  })

  it('pre-selects the generic Klipper adapter for a MainsailOS shaped device', () => {
    const { result } = renderHook(() => useAddPrinterForm('scan', undefined, [mainsailOs()], threeAdapters()))

    act(() => result.current.setPicked(mainsailOs()))

    expect(result.current.adapterId).toBe('klipper-generic')
  })

})

describe('useAddPrinterForm leaves the adapter to the user', () => {
  // A device no listed adapter recognizes gets no adapter: a guess would run another printer's
  // enrollment on it. Add stays off until the user picks one.
  it('picks no adapter when none of them recognizes the device', () => {
    const onlyTheU1 = [makeAdapterInfo()]
    const { result } = renderHook(() => useAddPrinterForm('scan', undefined, [voron()], onlyTheU1))

    act(() => result.current.setPicked(voron()))
    act(() => result.current.setNick('Trident'))

    expect(result.current.adapterId).toBe('')
    expect(result.current.canAdd).toBe(false)
  })

  it('picks no adapter for a MainsailOS shaped device on a U1-only build', () => {
    const onlyTheU1 = [makeAdapterInfo()]
    const { result } = renderHook(() => useAddPrinterForm('scan', undefined, [mainsailOs()], onlyTheU1))

    act(() => result.current.setPicked(mainsailOs()))

    expect(result.current.adapterId).toBe('')
  })

  // A rule naming only the software a host runs is no reason to run that adapter on a gadget.
  it('picks no adapter for a gadget that only a software rule matches', () => {
    const sonosOnMoonraker = { ...mainsailOs(), host: 'Sonos-347E5CFE82E2.local' }
    const { result } = renderHook(() => useAddPrinterForm('scan', undefined, [sonosOnMoonraker], threeAdapters()))

    act(() => result.current.setPicked(sonosOnMoonraker))

    expect(result.current.adapterId).toBe('')
  })

  it('lets the user add an unclaimed device once they choose its adapter', () => {
    const { result } = renderHook(() => useAddPrinterForm('scan', undefined, [voron()], [makeAdapterInfo()]))

    act(() => result.current.setPicked(voron()))
    act(() => result.current.setNick('Trident'))
    act(() => result.current.setAdapterId('snapmaker-u1'))

    expect(result.current.canAdd).toBe(true)
  })
})

describe('useAddPrinterForm', () => {
  it('turns Add off when the adapter the user chose is pulled from the lists', () => {
    const { result, rerender } = renderHook((adapters: AdapterInfo[]) => useAddPrinterForm('manual', undefined, [], adapters), { initialProps: threeAdapters() })
    act(() => {
      result.current.setManualIp('192.0.2.9')
      result.current.setNick('Bench')
      result.current.setAdapterId('voron-24')
    })

    rerender(threeAdapters().filter((adapter) => adapter.id !== 'voron-24'))

    expect(result.current.canAdd).toBe(false)
  })

  // The first adapter of the list is no better guess than any other: a wrong one runs another
  // printer's enrollment, so the user picks.
  it('pre-fills no adapter on the manual tab, and keeps Add off until the user picks one', () => {
    const { result } = renderHook(() => useAddPrinterForm('manual', undefined, [], threeAdapters()))
    act(() => {
      result.current.setManualIp('192.0.2.9')
      result.current.setNick('Bench')
    })
    expect(result.current.adapterId).toBe('')
    expect(result.current.canAdd).toBe(false)

    act(() => result.current.setAdapterId('voron-24'))

    expect(result.current.canAdd).toBe(true)
  })

  it('returns every field to its default when the tab is switched', () => {
    const { result } = renderHook(() => useAddPrinterForm('manual', undefined, [], threeAdapters()))
    act(() => {
      result.current.setManualIp('192.0.2.9')
      result.current.setNick('Bench')
      result.current.setAdapterId('voron-24')
    })
    expect(result.current.canAdd).toBe(true)

    act(() => result.current.switchTab('scan'))

    expect(result.current.manualIp).toBe('')
    expect(result.current.nick).toBe('')
    expect(result.current.adapterId).toBe('')
  })
})

// First Run opens the form on a device it already listed; that device keeps announcing services.
describe('useAddPrinterForm opened on a listed device', () => {
  it('keeps the typed nickname and adopts the newly matched adapter when a later sighting arrives', () => {
    const webPageFirst = { ...mainsailOs(), service: '_http._tcp', services: ['_http._tcp'] }
    const adapters = threeAdapters()
    const { result, rerender } = renderHook(
      (discovered: NetworkDevice[]) => useAddPrinterForm('scan', 'm-1', discovered, adapters),
      { initialProps: [webPageFirst] },
    )
    act(() => result.current.setNick('Workshop'))

    rerender([{ ...webPageFirst, services: ['_http._tcp', '_moonraker._tcp'] }])

    expect(result.current.nick).toBe('Workshop')
    expect(result.current.adapterId).toBe('klipper-generic')
  })

  it('picks the row First Run showed, with the services of every address of the host', () => {
    const onIpv4 = { ...mainsailOs(), service: '_http._tcp', services: ['_http._tcp'] }
    const onLinkLocal = { ...mainsailOs(), id: 'm-2', ip: 'fe80::8', service: '_moonraker._tcp', services: ['_moonraker._tcp'] }
    const discovered = [onIpv4, onLinkLocal]
    const { result } = renderHook(() => useAddPrinterForm('scan', 'm-1', discovered, threeAdapters()))

    expect(result.current.picked?.services).toEqual(['_http._tcp', '_moonraker._tcp'])
    expect(result.current.adapterId).toBe('klipper-generic')
  })
})

describe('useAddPrinterForm after the user picks another device', () => {
  it('keeps the user\'s pick when a later sighting of the first device arrives', () => {
    const adapters = threeAdapters()
    const { result, rerender } = renderHook(
      (discovered: NetworkDevice[]) => useAddPrinterForm('scan', 'm-1', discovered, adapters),
      { initialProps: [mainsailOs(), voron()] },
    )
    act(() => result.current.setPicked(voron()))

    rerender([{ ...mainsailOs(), model: 'Mainsail box' }, voron()])

    expect(result.current.picked?.id).toBe('v-1')
  })
})

describe('useAddPrinterForm when the user leaves the First Run device', () => {
  it('stays on the manual tab with its fields when a later sighting arrives', () => {
    const adapters = threeAdapters()
    const { result, rerender } = renderHook(
      (discovered: NetworkDevice[]) => useAddPrinterForm('scan', 'm-1', discovered, adapters),
      { initialProps: [mainsailOs()] },
    )
    act(() => result.current.switchTab('manual'))
    act(() => result.current.setNick('Workshop'))

    rerender([mainsailOs(), voron()])

    expect(result.current.picked).toBeNull()
    expect(result.current.nick).toBe('Workshop')
  })

  it('refreshes a device picked from the list when it answers on a new service', () => {
    const webPageOnly = { ...mainsailOs(), service: '_http._tcp', services: ['_http._tcp'] }
    const adapters = threeAdapters()
    const { result, rerender } = renderHook(
      (discovered: NetworkDevice[]) => useAddPrinterForm('scan', undefined, discovered, adapters),
      { initialProps: [webPageOnly] },
    )
    act(() => result.current.setPicked(webPageOnly))

    rerender([{ ...webPageOnly, services: ['_http._tcp', '_moonraker._tcp'] }])

    expect(result.current.adapterId).toBe('klipper-generic')
  })
})

describe('useAddPrinterForm with an adapter chosen by hand', () => {
  it('keeps that adapter when a later sighting changes the match', () => {
    const webPageOnly = { ...mainsailOs(), service: '_http._tcp', services: ['_http._tcp'] }
    const adapters = threeAdapters()
    const { result, rerender } = renderHook(
      (discovered: NetworkDevice[]) => useAddPrinterForm('scan', 'm-1', discovered, adapters),
      { initialProps: [webPageOnly] },
    )
    act(() => result.current.setAdapterId('voron-24'))

    rerender([{ ...webPageOnly, services: ['_http._tcp', '_moonraker._tcp'] }])

    expect(result.current.adapterId).toBe('voron-24')
  })
})
