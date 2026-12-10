// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { mkdtempSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { beforeEach, describe, expect, it } from 'vitest'
import { bundledAdapter, bundledAdapterIds } from './bundled-adapters'

var registryDir: string

const ADAPTER = 'acme-printer'

function writeBundledIndex(bundledIndex: unknown): void {
  writeFileSync(join(registryDir, 'index.json'), JSON.stringify(bundledIndex))
}

describe('bundledAdapter', () => {
  beforeEach(() => {
    registryDir = mkdtempSync(join(tmpdir(), 'b3d-bundle-'))
  })

  it('has no copy when the build carries no bundled index', () => {
    expect(bundledAdapter(ADAPTER, registryDir)).toBeNull()
  })

  it('has no copy when the bundled index lists no adapters', () => {
    writeBundledIndex({ plugins: [] })

    expect(bundledAdapter(ADAPTER, registryDir)).toBeNull()
  })

  it('finds the shipped copy beside the bundled index', () => {
    writeBundledIndex({ adapters: [{ name: 'other', version: '9.0.0', download_url: 'other.b3' }, { name: ADAPTER, version: '1.0.0', download_url: 'acme-printer-1.0.0.b3' }] })

    expect(bundledAdapter(ADAPTER, registryDir)).toEqual({ version: '1.0.0', archivePath: join(registryDir, 'acme-printer-1.0.0.b3') })
  })

  it('never follows a bundled entry out of its folder', () => {
    writeBundledIndex({ adapters: [{ name: ADAPTER, version: '1.0.0', download_url: '../../elsewhere/acme.b3' }] })

    expect(bundledAdapter(ADAPTER, registryDir)?.archivePath).toBe(join(registryDir, 'acme.b3'))
  })

  it('ignores an entry with no version', () => {
    writeBundledIndex({ adapters: [{ name: ADAPTER, version: 1, download_url: 'acme-printer-1.0.0.b3' }] })

    expect(bundledAdapter(ADAPTER, registryDir)).toBeNull()
  })

  it('ignores an entry with no file', () => {
    writeBundledIndex({ adapters: [{ name: ADAPTER, version: '1.0.0' }] })

    expect(bundledAdapter(ADAPTER, registryDir)).toBeNull()
  })

  it('names every adapter the build ships, skipping entries with no name', () => {
    writeBundledIndex({ adapters: [{ name: 'other', version: '9.0.0' }, { version: '1.0.0' }, 'junk', { name: ADAPTER }] })

    expect(bundledAdapterIds(registryDir)).toEqual(['other', ADAPTER])
  })

  it('names no adapter when the build carries no bundled index', () => {
    expect(bundledAdapterIds(registryDir)).toEqual([])
  })
})
