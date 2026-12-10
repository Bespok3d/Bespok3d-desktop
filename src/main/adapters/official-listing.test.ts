// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest'
import { APP_CHANNELS } from '../channel'
import { officialRemoteSources } from '../registry'
import { RegistryFetchError } from '../registry/model'
import type { FetchedRegistry, IndexEntry, RegistryRef, SignatureCheck } from '../registry/model'
import { officialAdapterListing, officialListRefs, type ListingSources } from './official-listing'

vi.mock('electron', () => ({ app: { getPath: () => '/nonexistent', getVersion: () => '0.7.8' } }))
vi.mock('@electron-toolkit/utils', () => ({ is: { dev: true } }))

const ADAPTER = 'acme-printer'
const OFFICIAL: RegistryRef = { url: 'https://example.invalid/official/index.json', trust: 'project', locked: true, sourceName: 'Bespok3d Official' }
const PROVED_BY_ORG: SignatureCheck = { proof: 'signed', fingerprint: 'ORG', signer: 'Bespok3d', tier: 'project' }
const PROVED_BY_COMMUNITY: SignatureCheck = { proof: 'signed', fingerprint: 'COMMUNITY', signer: 'Someone', tier: 'community' }

function adapterEntry(version: string, extra: Partial<IndexEntry> = {}): IndexEntry {
  return { name: ADAPTER, version, sdk_version: 1, download_url: `https://example.invalid/${ADAPTER}-${version}.b3`, ...extra } as IndexEntry
}

function fetchedList(adapters: IndexEntry[], signature: SignatureCheck = PROVED_BY_ORG): FetchedRegistry {
  return { ref: OFFICIAL, index: { version: 1, plugins: [], adapters } as unknown as FetchedRegistry['index'], fromCache: false, signature }
}

function sources(fetchList: ListingSources['fetchList'], officialRefs: RegistryRef[] = [OFFICIAL]): ListingSources {
  return { officialRefs, fetchList, runningAppVersion: '0.7.8' }
}

function answering(list: FetchedRegistry): ListingSources {
  return sources(() => Promise.resolve(list))
}

describe('officialAdapterListing', () => {
  it('offers the newest listed version', async () => {
    const listing = await officialAdapterListing(ADAPTER, answering(fetchedList([adapterEntry('1.2.0'), adapterEntry('1.10.0'), adapterEntry('1.9.0')])))

    expect(listing).toEqual({ state: 'listed', version: '1.10.0', downloadUrl: `https://example.invalid/${ADAPTER}-1.10.0.b3` })
  })

  it('says the adapter is absent when the proved list does not name it', async () => {
    await expect(officialAdapterListing(ADAPTER, answering(fetchedList([{ ...adapterEntry('1.0.0'), name: 'other' }])))).resolves.toEqual({ state: 'absent' })
  })

  it('skips versions this app cannot run: a newer adapter SDK or a newer app floor', async () => {
    const list = fetchedList([adapterEntry('1.0.0'), adapterEntry('2.0.0', { sdk_version: 99 }), adapterEntry('3.0.0', { min_app_version: '99.0.0' })])

    await expect(officialAdapterListing(ADAPTER, answering(list))).resolves.toMatchObject({ state: 'listed', version: '1.0.0' })
  })

  it('is unreachable when a list cannot be fetched', async () => {
    const offline = sources(() => Promise.reject(new RegistryFetchError('network', 'offline')))

    await expect(officialAdapterListing(ADAPTER, offline)).resolves.toEqual({ state: 'unreachable' })
  })

  it('surfaces a failure that is not a fetch failure', async () => {
    const broken = sources(() => Promise.reject(new TypeError('bug')))

    await expect(officialAdapterListing(ADAPTER, broken)).rejects.toThrow('bug')
  })

  it('is unreachable when this build names no official list', async () => {
    await expect(officialAdapterListing(ADAPTER, sources(() => Promise.resolve(fetchedList([adapterEntry('1.0.0')])), []))).resolves.toEqual({ state: 'unreachable' })
  })

  it.each([
    ['signed by a community key, as an added repo is', PROVED_BY_COMMUNITY],
    ['unsigned', { proof: 'unsigned' } as SignatureCheck],
    ['carrying a failed signature', { proof: 'failed' } as SignatureCheck],
  ])('never takes an adapter from a list %s', async (_description, signature) => {
    await expect(officialAdapterListing(ADAPTER, answering(fetchedList([adapterEntry('1.0.0')], signature)))).resolves.toEqual({ state: 'unreachable' })
  })
})

describe('officialListRefs', () => {
  it.each(APP_CHANNELS.map((channel) => [channel.buildFlavor, channel]))('asks only the built-in official lists in a %s build', (_flavor, channel) => {
    const refs = officialListRefs(channel)

    expect(refs.map((ref) => ref.url)).toEqual(officialRemoteSources(channel).map((source) => source.url))
    expect(refs.every((ref) => ref.trust === 'project' && ref.locked)).toBe(true)
  })
})
