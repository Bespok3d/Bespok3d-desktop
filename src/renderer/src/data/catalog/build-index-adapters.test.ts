// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
// @ts-expect-error - build-time generator, plain JS with no type declarations
import { buildIndex } from '../../../../../scripts/app-bundle.mjs'

const STORE_PLUGIN_MANIFEST = {
  name: 'camera-hw-accel',
  title: 'Camera HW Accel',
  version: '0.2.0',
  description: 'Camera streaming.',
  tagline: 'Stream cameras.',
  category: 'camera',
  channel: 'stable',
  publisher: 'PLACEHOLDER',
  published_at: '2025-08-14',
  updated_at: '2026-04-22',
}

const ADAPTER_MANIFEST = {
  kind: 'adapter',
  name: 'sample-printer',
  title: 'Sample Printer',
  version: '1.2.0-pre',
  description: 'Teaches the app one printer.',
  tagline: 'One printer.',
  category: 'adapter',
  channel: 'stable',
  publisher: 'PLACEHOLDER',
  printer_specific: true,
  published_at: '2026-01-01',
  updated_at: '2026-12-01',
  sdk_version: 1,
  client: 'files/client.js',
  min_app_version: '0.7.8',
  picker: { label: 'Sample Printer' },
  discovery: [{ service: '_sample._tcp' }],
  step_labels: { 'install-daemon': 'Installing the daemon' },
  changelog: 'doc/CHANGELOG.md',
}

type CatalogEntry = Record<string, unknown>
type BuiltIndex = { updated: string; plugins: CatalogEntry[]; adapters?: CatalogEntry[] }

function entryNames(entries: CatalogEntry[]) {
  return entries.map((entry) => entry.name)
}

describe('buildIndex adapters section', () => {
  it('routes an adapter into adapters[] and never among the store plugins', () => {
    const index: BuiltIndex = buildIndex([STORE_PLUGIN_MANIFEST, ADAPTER_MANIFEST])

    expect(entryNames(index.plugins)).toEqual(['camera-hw-accel'])
    expect(entryNames(index.adapters ?? [])).toEqual(['sample-printer'])
  })

  it('leaves the section out of a bundle that carries no adapter', () => {
    const index: BuiltIndex = buildIndex([STORE_PLUGIN_MANIFEST])

    expect(index).not.toHaveProperty('adapters')
  })

  it('writes the entry the app opens offline: no kind, its sdk, its .b3 and its packed fingerprint', () => {
    const packedFingerprints = { 'sample-printer-1.2.0-pre.b3': 'sha256:adapter' }
    const index: BuiltIndex = buildIndex([ADAPTER_MANIFEST], {}, undefined, packedFingerprints)
    const adapterEntry = (index.adapters ?? [])[0]

    expect(adapterEntry).not.toHaveProperty('kind')
    expect(adapterEntry).toMatchObject({
      sdk_version: 1,
      download_url: 'sample-printer-1.2.0-pre.b3',
      doc_url: 'sample-printer/doc/README.md',
      changelog_url: 'sample-printer/doc/CHANGELOG.md',
      fingerprint: 'sha256:adapter',
      picker: ADAPTER_MANIFEST.picker,
      discovery: ADAPTER_MANIFEST.discovery,
      step_labels: ADAPTER_MANIFEST.step_labels,
    })
  })

  it('never puts a dev build tag on the adapter version, which must match its packed manifest', () => {
    const index: BuiltIndex = buildIndex([ADAPTER_MANIFEST], { 'sample-printer@1.2.0-pre': '+dev.1234abcd' })

    expect((index.adapters ?? [])[0].version).toBe('1.2.0-pre')
  })

  it('counts the adapter when it names the newest update', () => {
    const index: BuiltIndex = buildIndex([STORE_PLUGIN_MANIFEST, ADAPTER_MANIFEST])

    expect(index.updated).toBe('2026-12-01')
  })
})
