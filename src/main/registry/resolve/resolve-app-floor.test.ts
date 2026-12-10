// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// An item that needs a newer app is not offered, and is counted so the store can offer the update.
import { describe, it, expect } from 'vitest'
import { resolveCatalog } from './index'
import { DEFAULT_LIMITS } from '../model'
import type { RegistryRef, RegistryIndex, IndexEntry, FetchedRegistry } from '../model'

function listOf(name: string, plugins: IndexEntry[], collections: IndexEntry[] = [], children: string[] = []): RegistryIndex {
  return {
    schema_version: 1, name, publisher: 'PLACEHOLDER', updated: '2026-12-01',
    plugins, collections, adapters: [], lists: children.map((url) => ({ name: url, url })),
  }
}

function servedFrom(lists: Record<string, RegistryIndex>) {
  return async (ref: RegistryRef): Promise<FetchedRegistry | null> =>
    ({ ref, index: lists[ref.url], fromCache: false, signature: { proof: 'unsigned' } })
}

const ROOT: RegistryRef = { url: 'root', trust: 'project', locked: true }
const NEEDS_078 = { min_app_version: '0.7.8' }

function quiet(): void {}

describe('resolveCatalog app floor', () => {
  it('holds back plugins and collections above the running app and counts them once', async () => {
    const lists = {
      root: listOf('Root', [{ name: 'camera', version: '2.0.0', ...NEEDS_078 }, { name: 'rfid', version: '1.0.0' }],
        [{ name: 'all-the-tags', version: '1.0.0', ...NEEDS_078 }], ['child']),
      child: listOf('Child', [{ name: 'camera', version: '2.0.0', ...NEEDS_078 }]),
    }
    const result = await resolveCatalog([ROOT], servedFrom(lists), DEFAULT_LIMITS, quiet, '0.7.7')
    expect(result.plugins.map((entry) => entry.name)).toEqual(['rfid'])
    expect(result.collections).toEqual([])
    expect(result.needsNewerApp.map((item) => item.name).sort()).toEqual(['all-the-tags', 'camera'])
  })

  it('still offers an older copy this app can run from another list', async () => {
    const lists = {
      root: listOf('Root', [{ name: 'camera', version: '2.0.0', ...NEEDS_078 }], [], ['child']),
      child: listOf('Child', [{ name: 'camera', version: '1.0.0' }]),
    }
    const result = await resolveCatalog([ROOT], servedFrom(lists), DEFAULT_LIMITS, quiet, '0.7.7')
    expect(result.plugins.map((entry) => entry.version)).toEqual(['1.0.0'])
  })

  it('offers everything when the app meets the floor', async () => {
    const lists = { root: listOf('Root', [{ name: 'camera', version: '2.0.0', ...NEEDS_078 }]) }
    const result = await resolveCatalog([ROOT], servedFrom(lists), DEFAULT_LIMITS, quiet, '0.7.8')
    expect(result.plugins).toHaveLength(1)
    expect(result.needsNewerApp).toEqual([])
  })
})
