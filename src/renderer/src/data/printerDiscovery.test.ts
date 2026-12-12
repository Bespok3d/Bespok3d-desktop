// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import type { DiscoveredPrinterRecord } from '../env'
import { makeAdapterInfo } from '../test/fixtures'
import {
  looksLikePrinter,
  networkDeviceOf,
  vendorFromMac,
  discoveredVendorLabel,
  mergeDiscovered,
  dedupeDevices,
  type NetworkDevice,
} from './printerDiscovery'

function sighting(parts: Partial<DiscoveredPrinterRecord>): DiscoveredPrinterRecord {
  return {
    id: 'mdns-test',
    host: 'host.local',
    ip: '192.0.2.1',
    model: 'Network device',
    vendor: 'Unknown',
    service: '_http._tcp',
    ...parts,
  }
}

function record(parts: Partial<DiscoveredPrinterRecord>): NetworkDevice {
  return networkDeviceOf(sighting(parts))
}

const U1_ONLY = [makeAdapterInfo()]

const U1_AND_GENERIC_KLIPPER = [
  makeAdapterInfo(),
  makeAdapterInfo({ id: 'klipper-generic', discovery: [{ service: 'moonraker' }, { service: 'klipper' }] }),
]

// What a real U1 puts on the wire: only its own service, a serial-number hostname, and the model
// from its TXT record.
const REAL_U1 = record({
  host: '811002603291000958GG.local',
  model: 'Snapmaker U1',
  vendor: 'Unknown',
  service: '_snapmaker._tcp',
})

describe('looksLikePrinter', () => {
  it('keeps the Snapmaker U1 through the U1 adapter rules', () => {
    expect(looksLikePrinter(REAL_U1, U1_ONLY)).toBe(true)
  })

  it('knows no printer before any adapter is installed', () => {
    expect(looksLikePrinter(REAL_U1, [])).toBe(false)
  })

  it('keeps a printer kind the app has never heard of, from its adapter rule', () => {
    const acme = [makeAdapterInfo({ id: 'acme-x1', discovery: [{ model: 'acme' }] })]
    expect(looksLikePrinter(record({ model: 'Acme X1' }), acme)).toBe(true)
  })

  it('keeps a printer an adapter names by its hostname', () => {
    const voron = [makeAdapterInfo({ id: 'voron', discovery: [{ host: 'voron' }] })]
    expect(looksLikePrinter(record({ host: 'voron-trident.local' }), voron)).toBe(true)
  })

  it('keeps a Klipper host found through a service rule', () => {
    expect(looksLikePrinter(record({ service: '_moonraker._tcp' }), U1_AND_GENERIC_KLIPPER)).toBe(true)
  })

  it('rejects a device no adapter rule matches', () => {
    expect(looksLikePrinter(record({ host: 'voron-trident.local' }), U1_AND_GENERIC_KLIPPER)).toBe(false)
  })

  it('keeps a Klipper box announcing Moonraker when no adapter claims it', () => {
    expect(looksLikePrinter(record({ host: 'voron-trident.local', service: '_moonraker._tcp' }), U1_ONLY)).toBe(true)
  })

  it('keeps Moonraker as the only service that makes a printer without an adapter', () => {
    expect(looksLikePrinter(record({ service: '_moonraker-proxy._tcp' }), U1_ONLY)).toBe(false)
    expect(looksLikePrinter(record({ service: '_http._tcp' }), U1_ONLY)).toBe(false)
  })
})

// A rule that names only the software a device runs could also match a gadget running it.
describe('looksLikePrinter keeps known gadgets out', () => {
  it('rejects the consumer devices that leaked into the collapsed list', () => {
    const intruders = [
      record({ host: 'Hestia.local' }),
      record({ host: '2824C9F50C7D.local', service: '_airplay._tcp' }),
      record({ host: '90395F4EC912.local', service: '_googlecast._tcp' }),
      record({ host: '9ace56dc-4734790124da.local', model: 'KD-50X81J' }),
      record({ host: 'Sonos-347E5CFE82E2.local' }),
      record({ host: 'eWeLink_1000c8bcfc.local' }),
      record({ host: 'iPad-di-giuseppe.local', service: '_companion-link._tcp' }),
    ]
    intruders.forEach((device) => expect(looksLikePrinter(device, U1_AND_GENERIC_KLIPPER)).toBe(false))
  })

  it('rejects a known gadget even when it runs the software a service rule names', () => {
    const sonosOnMoonraker = record({ host: 'Sonos-347E5CFE82E2.local', service: '_moonraker._tcp' })
    expect(looksLikePrinter(sonosOnMoonraker, U1_AND_GENERIC_KLIPPER)).toBe(false)
    expect(looksLikePrinter(sonosOnMoonraker, U1_ONLY)).toBe(false)
  })

  it('rejects a device on a known consumer NIC that only a service rule matches', () => {
    const gadget = record({ host: 'abcd1234.local', service: '_moonraker._tcp', mac: '34:7e:5c:11:22:33' })
    expect(looksLikePrinter(gadget, U1_AND_GENERIC_KLIPPER)).toBe(false)
  })
})

describe('looksLikePrinter on a device seen on several services', () => {
  // The record kept for the IP is the web page sighting; the moonraker one came later.
  it('matches a service rule on any service the device announced, not only the kept one', () => {
    const webPageFirst = networkDeviceOf(sighting({ service: '_http._tcp' }))
    const device = mergeDiscovered(webPageFirst, sighting({ service: '_moonraker._tcp' }))
    expect(device.service).toBe('_http._tcp')
    expect(looksLikePrinter(device, U1_AND_GENERIC_KLIPPER)).toBe(true)
  })
})

describe('vendorFromMac', () => {
  it('maps an OUI to its vendor and pads short macOS octets', () => {
    expect(vendorFromMac('34:7e:5c:1:2:3')).toBe('Sonos')
  })

  it('returns undefined for an unknown or missing OUI', () => {
    expect(vendorFromMac('aa:bb:cc:dd:ee:ff')).toBeUndefined()
    expect(vendorFromMac(undefined)).toBeUndefined()
  })
})

describe('discoveredVendorLabel', () => {
  it('prefers the OUI vendor over a generic model', () => {
    expect(discoveredVendorLabel(record({ mac: '34:7e:5c:00:00:01' }))).toBe('Sonos')
  })

  it('falls back to the advertised vendor, else nothing', () => {
    expect(discoveredVendorLabel(record({ vendor: 'Shelly' }))).toBe('Shelly')
    expect(discoveredVendorLabel(record({}))).toBeUndefined()
  })
})

describe('mergeDiscovered', () => {
  it('upgrades a generic model when a richer emit arrives', () => {
    const existing = record({ model: 'Network device' })
    const found = record({ model: 'Snapmaker U1', vendor: 'Snapmaker' })
    expect(mergeDiscovered(existing, found).model).toBe('Snapmaker U1')
  })

  it('backfills the MAC without disturbing an already-known model', () => {
    const existing = record({ model: 'Snapmaker U1' })
    const found = record({ model: 'Network device', mac: '11:22:33:44:55:66' })
    const merged = mergeDiscovered(existing, found)
    expect(merged.model).toBe('Snapmaker U1')
    expect(merged.mac).toBe('11:22:33:44:55:66')
  })

  it('adds a service the device had not announced yet', () => {
    const merged = mergeDiscovered(record({}), sighting({ service: '_moonraker._tcp' }))
    expect(merged.services).toEqual(['_http._tcp', '_moonraker._tcp'])
  })

  it('returns the same object when nothing improves', () => {
    const existing = record({ model: 'Snapmaker U1', mac: '11:22:33:44:55:66' })
    expect(mergeDiscovered(existing, record({}))).toBe(existing)
  })
})

describe('dedupeDevices', () => {
  it('keeps one row per host even when scanners emit different ids', () => {
    const records = [
      record({ host: 'u1.local', id: 'mdns-raw', ip: '192.0.2.108' }),
      record({ host: 'u1.local', id: 'mdns-dnssd', ip: '192.0.2.108' }),
      record({ host: 'sonos.local', ip: '192.0.2.211' }),
    ]
    expect(dedupeDevices(records).map((entry) => entry.host)).toEqual(['u1.local', 'sonos.local'])
  })

  it('prefers the IPv4 address over an IPv6 link-local for the same host', () => {
    const records = [
      record({ host: 'u1.local', ip: 'fe80::88b:4340:334c:d7b5' }),
      record({ host: 'u1.local', ip: '192.0.2.108' }),
    ]
    const unique = dedupeDevices(records)
    expect(unique).toHaveLength(1)
    expect(unique[0].ip).toBe('192.0.2.108')
  })

  it('takes the model the link-local sighting knew when the IPv4 one had none', () => {
    const records = [
      record({ host: 'u1.local', ip: '192.0.2.108' }),
      record({ host: 'u1.local', ip: 'fe80::1', model: 'Snapmaker U1', service: '_snapmaker._tcp' }),
    ]
    const unique = dedupeDevices(records)
    expect(unique[0].ip).toBe('192.0.2.108')
    expect(unique[0].model).toBe('Snapmaker U1')
  })

  it('keeps every service either sighting of the host announced', () => {
    const records = [
      record({ host: 'box.local', ip: '192.0.2.40', service: '_http._tcp' }),
      record({ host: 'box.local', ip: 'fe80::1', service: '_moonraker._tcp' }),
    ]
    const unique = dedupeDevices(records)
    expect(unique[0].ip).toBe('192.0.2.40')
    expect(unique[0].services).toEqual(['_http._tcp', '_moonraker._tcp'])
  })
})
