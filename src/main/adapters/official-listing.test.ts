// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest'
import { APP_CHANNELS } from '../channel'
import { officialRemoteSources } from '../registry'
import { RegistryFetchError } from '../registry/model'
import type { FetchedRegistry, IndexEntry, RegistryRef, SignatureCheck } from '../registry/model'
import { officialAdapterIds, officialAdapterListing, officialListRefs, officialNamesAdapter, officialPulledReason, type ListingSources } from './official-listing'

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

describe('pulled versions', () => {
  it('never offers a version its publisher pulled', async () => {
    const list = fetchedList([adapterEntry('1.0.0'), adapterEntry('1.1.0', { pulled_reason: 'it stops prints' } as Partial<IndexEntry>)])

    await expect(officialAdapterListing(ADAPTER, answering(list))).resolves.toMatchObject({ state: 'listed', version: '1.0.0' })
  })

  it('reads the reason published for the pulled version', async () => {
    const list = fetchedList([adapterEntry('1.0.0'), adapterEntry('1.1.0', { pulled_reason: 'it stops prints' } as Partial<IndexEntry>)])

    await expect(officialPulledReason(ADAPTER, '1.1.0', answering(list))).resolves.toBe('it stops prints')
    await expect(officialPulledReason(ADAPTER, '1.0.0', answering(list))).resolves.toBeUndefined()
  })

  it('reads no reason from a list proved by someone else', async () => {
    const list = fetchedList([adapterEntry('1.1.0', { pulled_reason: 'forged' } as Partial<IndexEntry>)], PROVED_BY_COMMUNITY)

    await expect(officialPulledReason(ADAPTER, '1.1.0', answering(list))).resolves.toBeUndefined()
  })
})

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

describe('officialAdapterIds', () => {
  it('names each adapter the proved lists offer a usable copy of, once', async () => {
    const list = fetchedList([adapterEntry('1.0.0'), adapterEntry('1.1.0'), { ...adapterEntry('2.0.0'), name: 'other-printer' }])

    await expect(officialAdapterIds(sources(() => Promise.resolve(list), [OFFICIAL, { ...OFFICIAL, url: 'https://example.invalid/mirror/index.json' }]))).resolves.toEqual([ADAPTER, 'other-printer'])
  })

  it('leaves out an adapter whose every version needs a newer SDK or app', async () => {
    const list = fetchedList([adapterEntry('2.0.0', { sdk_version: 99 }), adapterEntry('3.0.0', { min_app_version: '99.0.0' })])

    await expect(officialAdapterIds(answering(list))).resolves.toEqual([])
  })

  it('offers nothing from a list that is unreachable or not proved by the org', async () => {
    const offline = sources(() => Promise.reject(new RegistryFetchError('network', 'offline')))

    await expect(officialAdapterIds(offline)).resolves.toEqual([])
    await expect(officialAdapterIds(answering(fetchedList([adapterEntry('1.0.0')], PROVED_BY_COMMUNITY)))).resolves.toEqual([])
  })
})

describe('officialNamesAdapter', () => {
  it('names an adapter whose only versions need a newer SDK or app', async () => {
    const list = fetchedList([adapterEntry('2.0.0', { sdk_version: 99 }), adapterEntry('3.0.0', { min_app_version: '99.0.0' })])

    await expect(officialNamesAdapter(ADAPTER, answering(list))).resolves.toBe(true)
  })

  it('does not name an adapter whose every version was pulled, or one a stranger listed', async () => {
    const pulled = fetchedList([adapterEntry('1.0.0', { pulled_reason: 'withdrawn' } as Partial<IndexEntry>)])

    await expect(officialNamesAdapter(ADAPTER, answering(pulled))).resolves.toBe(false)
    await expect(officialNamesAdapter(ADAPTER, answering(fetchedList([adapterEntry('1.0.0')], PROVED_BY_COMMUNITY)))).resolves.toBe(false)
  })
})
