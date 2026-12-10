// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Runs inside a v0.7.7-beta checkout (see run.sh): the shipped resolver must list the same catalog from
// the new index shape (adapters, expires, min_app_version) as from today's index.
import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'

vi.mock('electron', () => ({ app: { getPath: () => '/nonexistent', getVersion: () => '0.7.7-beta' } }))

import { resolveCatalog } from '../../src/main/registry/resolve/index'
import { toFetchedRegistry } from '../../src/main/registry/resolve/served-index'
import { DEFAULT_LIMITS } from '../../src/main/registry/model'
import type { RegistryRef } from '../../src/main/registry/model'

const MAIN_URL = 'https://github.com/Bespok3d/main-index/raw/main/index.json'
const INDEX_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000
const NEWEST_APP = '0.7.8'

function withAppFloor(entries: Record<string, unknown>[] | undefined): Record<string, unknown>[] | undefined {
  return entries?.map((entry, position) => (position === 0 ? { ...entry, min_app_version: NEWEST_APP } : entry))
}

function newShape(bytes: string, isMain: boolean): string {
  const index = JSON.parse(bytes)
  const floored = { ...index, plugins: withAppFloor(index.plugins), collections: withAppFloor(index.collections) }
  const signedShape = isMain ? { ...floored, adapters: [], expires: new Date(Date.now() + INDEX_LIFETIME_MS).toISOString() } : floored

  return `${JSON.stringify(signedShape, null, 2)}\n`
}

async function listBytes(url: string): Promise<string> {
  if (url === MAIN_URL) return readFileSync(process.env.MAIN_INDEX as string, 'utf8')
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)

  return response.text()
}

function fetcherFor(useNewShape: boolean) {
  return async function fetchServed(ref: RegistryRef) {
    const raw = await listBytes(ref.url)
    const bytes = useNewShape ? newShape(raw, ref.url === MAIN_URL) : raw

    return toFetchedRegistry(ref, { bytes, signature: null }, false)
  }
}

// The sub-lists are fetched at the same time, so the order they land in changes from run to run.
function comparableCatalog(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(comparableCatalog).sort(byContent)
  if (value === null || typeof value !== 'object') return value

  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'min_app_version').map(([key, inner]) => [key, comparableCatalog(inner)]))
}

function byContent(left: unknown, right: unknown): number {
  return JSON.stringify(left).localeCompare(JSON.stringify(right))
}

describe('v0.7.7-beta resolver on the new index', () => {
  it('lists the same plugins, collections and lists as on today\'s index', async () => {
    const root: RegistryRef = { url: MAIN_URL, trust: 'project', locked: true, sourceName: 'Bespok3d Official' }
    const today = await resolveCatalog([root], fetcherFor(false), DEFAULT_LIMITS, () => {})
    const next = await resolveCatalog([root], fetcherFor(true), DEFAULT_LIMITS, () => {})
    console.log(JSON.stringify({
      plugins: today.plugins.length, collections: today.collections.length, registries: today.registries.length,
      failedLists: today.failures.map((failure) => failure.url), floorCarried: JSON.stringify(next).includes('min_app_version'),
    }))
    expect(today.plugins.length).toBeGreaterThan(0)
    expect(comparableCatalog(next)).toEqual(comparableCatalog(today))
  })
})
