// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { bestAdapterMatch } from '@bespok3d/contract/adapter-sdk'
import type { DiscoveredPrinterRecord } from '../env'

// A device as the scan knows it: the last sighting's fields, plus every service it announced over the
// scan. A printer often answers first for its web page and only later for moonraker, and an adapter
// rule naming moonraker must still recognize it.
export interface NetworkDevice extends DiscoveredPrinterRecord {
  services: string[]
}

export function networkDeviceOf(found: DiscoveredPrinterRecord): NetworkDevice {
  return { ...found, services: [found.service] }
}

const MOONRAKER_SERVICE = /^_moonraker\._(?:tcp|udp)\b/i

// Names that consumer gadgets put in their mDNS hostname. A match is a strong "not a
// printer" signal even when we have no MAC and the device hides behind a generic model.
const CONSUMER_NAME_HINTS = [
  'sonos',
  'ewelink',
  'shelly',
  'chromecast',
  'googlecast',
  'google-nest',
  'google-home',
  'nest',
  'alexa',
  'firetv',
  'fire-tv',
  'roku',
  'appletv',
  'apple-tv',
  'ipad',
  'iphone',
  'macbook',
  'homepod',
  'airport',
  'bravia',
  'samsung',
  'webos',
  'hue',
  'lifx',
  'tasmota',
  'esphome',
  'tuya',
  'wyze',
  'eufy',
  'heos',
  'tp-link',
  'tplink',
  'dlink',
  'fritz',
  'unifi',
]

// MAC OUI (first three octets) to a friendly vendor name, for the consumer gadgets
// that crowd a home network. Used both to label a row and to keep it out of the
// printer list. Not exhaustive: a missing OUI just falls back to the other signals.
const OUI_VENDORS = new Map<string, string>([
  ['001451', 'Apple'],
  ['0017f2', 'Apple'],
  ['001b63', 'Apple'],
  ['0023df', 'Apple'],
  ['002500', 'Apple'],
  ['28cfda', 'Apple'],
  ['3c15c2', 'Apple'],
  ['60f445', 'Apple'],
  ['8866a5', 'Apple'],
  ['90b0ed', 'Apple'],
  ['a483e7', 'Apple'],
  ['dca904', 'Apple'],
  ['f01898', 'Apple'],
  ['f0b3ec', 'Apple'],
  ['000e58', 'Sonos'],
  ['347e5c', 'Sonos'],
  ['5caafd', 'Sonos'],
  ['48a6b8', 'Sonos'],
  ['78828a', 'Sonos'],
  ['949f3e', 'Sonos'],
  ['b8e937', 'Sonos'],
  ['f4f5d8', 'Google'],
  ['f88fca', 'Google'],
  ['1cf29a', 'Google'],
  ['30fd38', 'Google'],
  ['6cadf8', 'Google'],
  ['44650d', 'Amazon'],
  ['6837e9', 'Amazon'],
  ['fc65de', 'Amazon'],
  ['74c246', 'Amazon'],
  ['b0a737', 'Roku'],
  ['cc6da0', 'Roku'],
  ['d83134', 'Roku'],
  ['fcf152', 'Sony'],
  ['0013a9', 'Sony'],
  ['30f9ed', 'Sony'],
  ['543986', 'Sony'],
  ['ac9b0a', 'Sony'],
  ['00e091', 'LG'],
  ['10683f', 'LG'],
  ['c4366c', 'LG'],
  ['246f28', 'Espressif'],
  ['30aea4', 'Espressif'],
  ['a4cf12', 'Espressif'],
  ['7c9ebd', 'Espressif'],
  ['8caab5', 'Espressif'],
])

function ouiOf(mac: string | undefined): string | undefined {
  if (!mac) return undefined
  const hex = mac.replace(/[^0-9a-f]/gi, '').toLowerCase()

  return hex.length >= 6 ? hex.slice(0, 6) : undefined
}

export function vendorFromMac(mac: string | undefined): string | undefined {
  const oui = ouiOf(mac)

  return oui ? OUI_VENDORS.get(oui) : undefined
}

function looksLikeConsumerGadget(record: DiscoveredPrinterRecord): boolean {
  if (vendorFromMac(record.mac)) return true
  const name = record.host.toLowerCase()

  return CONSUMER_NAME_HINTS.some((hint) => name.includes(hint))
}

// The adapters' own discovery rules say which devices are printers, so a new printer kind shows in the
// scan without an app release. A rule naming the printer settles it; a rule naming only the software
// it runs could also match some gadget running the same software, so a known gadget stays out. A
// Klipper box announcing Moonraker was always a printer, so it stays one until an adapter claims it.
export function looksLikePrinter(device: NetworkDevice, adapters: AdapterInfo[]): boolean {
  const match = bestAdapterMatch(adapters, device)
  if (match?.namesThePrinter) return true
  if (looksLikeConsumerGadget(device)) return false

  return match !== undefined || announcesMoonraker(device)
}

// Matched on the exact service label (_moonraker._tcp), never as a loose substring.
function announcesMoonraker(device: NetworkDevice): boolean {
  return device.services.some((service) => MOONRAKER_SERVICE.test(service))
}

// A friendly label for the discovered row: the OUI vendor if we know it, else the
// device's own advertised vendor, else nothing (the caller shows the raw model).
export function discoveredVendorLabel(record: DiscoveredPrinterRecord): string | undefined {
  const known = vendorFromMac(record.mac)
  if (known) return known

  return record.vendor && record.vendor !== 'Unknown' ? record.vendor : undefined
}

// Fold a fresh discovery emit into the device we already hold for that IP. A later
// emit can upgrade a generic "Network device" to a real model, add a service not seen
// yet, or backfill the MAC once the ARP table warms up. Returns the same object when
// nothing improved so the caller can skip a re-render.
export function mergeDiscovered(existing: NetworkDevice, found: DiscoveredPrinterRecord): NetworkDevice {
  const modelUpgrade = found.model !== 'Network device' && existing.model === 'Network device'
  const macUpgrade = !existing.mac && Boolean(found.mac)
  const serviceUpgrade = !existing.services.includes(found.service)
  if (!modelUpgrade && !macUpgrade && !serviceUpgrade) return existing

  return {
    ...existing,
    model: modelUpgrade ? found.model : existing.model,
    vendor: modelUpgrade ? found.vendor : existing.vendor,
    service: modelUpgrade ? found.service : existing.service,
    services: servicesOfBoth(existing.services, [found.service]),
    mac: existing.mac ?? found.mac,
  }
}

function servicesOfBoth(kept: string[], seen: string[]): string[] {
  return [...kept, ...seen.filter((service) => !kept.includes(service))]
}

function isIpv4(ip: string): boolean {
  return !ip.includes(':')
}

// One physical device shows up under several ids (raw and dns-sd scanners) and several
// addresses (IPv4 plus a long IPv6 link-local). The hostname is the real identity, so
// collapse to one row per host and keep the IPv4 address when we have it: a routable
// printer address beats an unusable fe80:: link-local in the row.
export function dedupeDevices(devices: NetworkDevice[]): NetworkDevice[] {
  const byHost = new Map<string, NetworkDevice>()
  devices.forEach((device) => {
    const current = byHost.get(device.host)
    byHost.set(device.host, current ? oneDeviceOf(current, device) : device)
  })

  return Array.from(byHost.values())
}

// The row keeps the IPv4 sighting, upgraded with what the other sighting knew: its model, its MAC
// and every service it announced.
function oneDeviceOf(current: NetworkDevice, other: NetworkDevice): NetworkDevice {
  const otherIsBetterAddress = isIpv4(other.ip) && !isIpv4(current.ip)
  const kept = otherIsBetterAddress ? other : current
  const dropped = otherIsBetterAddress ? current : other

  return { ...mergeDiscovered(kept, dropped), services: servicesOfBoth(kept.services, dropped.services) }
}
