// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useDiscoveryList } from './useDiscoveryList'
import { makeAdapterInfo } from '../../../test/fixtures'
import type { NetworkDevice } from '../../../data/printerDiscovery'

function printer(host: string, ip: string): NetworkDevice {
  return { id: `${host}-${ip}`, host, ip, model: 'Snapmaker U1', vendor: 'Snapmaker', service: '_klipper._tcp', services: ['_klipper._tcp'] }
}

function gadget(host: string, ip: string): NetworkDevice {
  return { id: `${host}-${ip}`, host, ip, model: 'Network device', vendor: 'Unknown', service: '_http._tcp', services: ['_http._tcp'] }
}

const U1_ONLY = [makeAdapterInfo()]

describe('useDiscoveryList', () => {
  it('dedupes by host and reports the deduped device count as total', () => {
    const discovered = [printer('u1.local', '192.0.2.5'), printer('u1.local', 'fe80::1'), gadget('thing.local', '192.0.2.9')]
    const { result } = renderHook(() => useDiscoveryList(discovered, U1_ONLY))
    expect(result.current.total).toBe(2)
  })

  it('hides non-printers until show-all is toggled on', () => {
    const discovered = [printer('u1.local', '192.0.2.5'), gadget('thing.local', '192.0.2.9')]
    const { result } = renderHook(() => useDiscoveryList(discovered, U1_ONLY))

    expect(result.current.visible).toHaveLength(1)
    expect(result.current.hiddenN).toBe(1)

    act(() => result.current.setShowAll(true))

    expect(result.current.visible).toHaveLength(2)
    expect(result.current.hiddenN).toBe(0)
  })
})
