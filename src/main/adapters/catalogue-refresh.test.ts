// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { mkdirSync, mkdtempSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { RegistryFetchError } from '../registry/model'
import type { FetchedRegistry, IndexEntry, RegistryRef, SignatureCheck } from '../registry/model'
import { signedAdapterPackage, throwawayKey, type ThrowawayKey } from './adapter-package.test.helpers'
import { getAdapter } from './catalogue'
import { refreshAdapterCatalogue } from './catalogue-refresh'
import { storedVersions } from './adapter-store'
import type { AdapterPlaces } from './index'
import { adapterOfferFor } from './offers'

var orgKey: ThrowawayKey
var strangerKey: ThrowawayKey
var workspace: string

const published = vi.hoisted(() => new Map<string, Buffer>())

vi.mock('electron', () => ({ app: { getPath: () => tmpdir(), getVersion: () => '0.7.8' } }))
vi.mock('@electron-toolkit/utils', () => ({ is: { dev: true } }))
vi.mock('../registry/asset-read', () => ({
  readReleaseAsset: (downloadUrl: string) => {
    const archiveBytes = published.get(downloadUrl)

    return archiveBytes ? Promise.resolve(archiveBytes) : Promise.reject(new Error('offline'))
  },
}))

const OFFICIAL: RegistryRef = { url: 'https://example.invalid/official/index.json', trust: 'project', locked: true, sourceName: 'Bespok3d Official' }
const PROVED_BY_ORG: SignatureCheck = { proof: 'signed', fingerprint: 'ORG', signer: 'Bespok3d', tier: 'project' }

beforeAll(async () => {
  orgKey = await throwawayKey('Org')
  strangerKey = await throwawayKey('Stranger')
})

beforeEach(() => {
  workspace = mkdtempSync(join(tmpdir(), 'b3d-adapter-refresh-'))
  mkdirSync(join(workspace, 'bundle'))
  published.clear()
})

function downloadUrlOf(adapterId: string, version: string): string {
  return `https://example.invalid/${adapterId}-${version}.b3`
}

function listEntry(adapterId: string, version: string): IndexEntry {
  return { name: adapterId, version, sdk_version: 1, download_url: downloadUrlOf(adapterId, version) } as IndexEntry
}

function pulledEntry(adapterId: string, version: string, pulledReason: string): IndexEntry {
  return { ...listEntry(adapterId, version), pulled_reason: pulledReason } as IndexEntry
}

function shipInBundle(bundledEntry: IndexEntry): void {
  writeFileSync(join(workspace, 'bundle', 'index.json'), JSON.stringify({ version: 1, plugins: [], adapters: [bundledEntry] }))
}

function noPrinterUses(): string[] {
  return []
}

function provedList(adapters: IndexEntry[]): FetchedRegistry {
  return { ref: OFFICIAL, index: { version: 1, plugins: [], adapters } as unknown as FetchedRegistry['index'], fromCache: false, signature: PROVED_BY_ORG }
}

async function publish(adapterId: string, version: string, signer: ThrowawayKey = orgKey): Promise<void> {
  published.set(downloadUrlOf(adapterId, version), await signedAdapterPackage({ id: adapterId, version }, signer))
}

function storeRoot(): string {
  return join(workspace, 'store')
}

function placesAnswering(fetchList: (ref: RegistryRef) => Promise<FetchedRegistry>): AdapterPlaces {
  return {
    sources: { officialRefs: [OFFICIAL], fetchList, runningAppVersion: '0.7.8' },
    storeRoot: storeRoot(),
    registryDir: join(workspace, 'bundle'),
    orgKey: orgKey.armoredPublicKey,
  }
}

function placesListing(adapters: IndexEntry[]): AdapterPlaces {
  return placesAnswering(() => Promise.resolve(provedList(adapters)))
}

describe('refreshAdapterCatalogue', () => {
  it('picks up an adapter this computer has never held', async () => {
    await publish('new-printer', '1.0.0')
    await refreshAdapterCatalogue(placesListing([listEntry('new-printer', '1.0.0')]), noPrinterUses)

    expect(getAdapter('new-printer')?.version).toBe('1.0.0')
  })

  it('offers an update of an adapter already held and keeps the held copy until the user applies it', async () => {
    await publish('updated-printer', '1.0.0')
    await publish('updated-printer', '1.1.0')
    await refreshAdapterCatalogue(placesListing([listEntry('updated-printer', '1.0.0')]), noPrinterUses)
    await refreshAdapterCatalogue(placesListing([listEntry('updated-printer', '1.0.0'), listEntry('updated-printer', '1.1.0')]), noPrinterUses)

    expect(getAdapter('updated-printer')?.version).toBe('1.0.0')
    expect(adapterOfferFor('updated-printer')).toEqual({ kind: 'update', version: '1.1.0' })
  })

  it('offers a rollback with the published reason when the held version is pulled', async () => {
    await publish('pulled-printer', '1.0.0')
    await publish('pulled-printer', '1.1.0')
    await refreshAdapterCatalogue(placesListing([listEntry('pulled-printer', '1.0.0'), listEntry('pulled-printer', '1.1.0')]), noPrinterUses)
    await refreshAdapterCatalogue(placesListing([listEntry('pulled-printer', '1.0.0'), pulledEntry('pulled-printer', '1.1.0', 'it stops prints')]), noPrinterUses)

    expect(getAdapter('pulled-printer')?.version).toBe('1.1.0')
    expect(adapterOfferFor('pulled-printer')).toEqual({ kind: 'rollback', version: '1.0.0', pulledReason: 'it stops prints' })
  })

  it('drops the offer when the listed version matches the held one again', async () => {
    await publish('settled-printer', '1.0.0')
    await publish('settled-printer', '1.1.0')
    await refreshAdapterCatalogue(placesListing([listEntry('settled-printer', '1.0.0')]), noPrinterUses)
    await refreshAdapterCatalogue(placesListing([listEntry('settled-printer', '1.0.0'), listEntry('settled-printer', '1.1.0')]), noPrinterUses)
    await refreshAdapterCatalogue(placesListing([listEntry('settled-printer', '1.0.0'), pulledEntry('settled-printer', '1.1.0', 'bug')]), noPrinterUses)

    expect(adapterOfferFor('settled-printer')).toBeUndefined()
  })
})

describe('refreshAdapterCatalogue: an adapter the list drops', () => {
  it('keeps the adapter in use and tells the user when the list drops it', async () => {
    await publish('kept-printer', '1.0.0')
    await refreshAdapterCatalogue(placesListing([listEntry('kept-printer', '1.0.0')]), noPrinterUses)
    await refreshAdapterCatalogue(placesListing([pulledEntry('kept-printer', '1.0.0', 'withdrawn')]), () => ['kept-printer'])
    await refreshAdapterCatalogue(placesAnswering(() => Promise.reject(new RegistryFetchError('network', 'offline'))), () => ['kept-printer'])

    expect(getAdapter('kept-printer')?.version).toBe('1.0.0')
    expect(adapterOfferFor('kept-printer')).toEqual({ kind: 'pulled', pulledReason: 'withdrawn' })
  })

  it('removes an adapter the list dropped that no printer uses and this build does not ship', async () => {
    await publish('gone-printer', '1.0.0')
    await refreshAdapterCatalogue(placesListing([listEntry('gone-printer', '1.0.0')]), noPrinterUses)
    const heldCopies = storedVersions(storeRoot(), 'gone-printer')
    await refreshAdapterCatalogue(placesListing([]), noPrinterUses)

    expect(heldCopies).toEqual(['1.0.0'])
    expect(storedVersions(storeRoot(), 'gone-printer')).toEqual([])
    expect(getAdapter('gone-printer')).toBeUndefined()
    expect(adapterOfferFor('gone-printer')).toBeUndefined()
  })

  it('keeps an adapter whose every listed version needs a newer app, with no offer', async () => {
    await publish('waiting-printer', '1.0.0')
    await refreshAdapterCatalogue(placesListing([listEntry('waiting-printer', '1.0.0')]), noPrinterUses)
    await refreshAdapterCatalogue(placesListing([{ ...listEntry('waiting-printer', '2.0.0'), sdk_version: 99 } as IndexEntry]), noPrinterUses)

    expect(getAdapter('waiting-printer')?.version).toBe('1.0.0')
    expect(storedVersions(storeRoot(), 'waiting-printer')).toEqual(['1.0.0'])
    expect(adapterOfferFor('waiting-printer')).toBeUndefined()
  })
})

describe('refreshAdapterCatalogue: an adapter this build ships', () => {
  it('keeps an adapter this build ships that the list never carried, with no offer', async () => {
    await publish('shipped-printer', '1.0.0')
    await refreshAdapterCatalogue(placesListing([listEntry('shipped-printer', '1.0.0')]), noPrinterUses)
    shipInBundle(listEntry('shipped-printer', '1.0.0'))
    await refreshAdapterCatalogue(placesListing([]), () => ['shipped-printer'])

    expect(getAdapter('shipped-printer')?.version).toBe('1.0.0')
    expect(adapterOfferFor('shipped-printer')).toBeUndefined()
  })

  it('tells the user when the list pulls the version of an adapter this build ships', async () => {
    await publish('shipped-pulled-printer', '1.0.0')
    await refreshAdapterCatalogue(placesListing([listEntry('shipped-pulled-printer', '1.0.0')]), noPrinterUses)
    shipInBundle(listEntry('shipped-pulled-printer', '1.0.0'))
    await refreshAdapterCatalogue(placesListing([pulledEntry('shipped-pulled-printer', '1.0.0', 'withdrawn')]), () => ['shipped-pulled-printer'])

    expect(adapterOfferFor('shipped-pulled-printer')).toEqual({ kind: 'pulled', pulledReason: 'withdrawn' })
  })
})

describe('refreshAdapterCatalogue, one pass', () => {
  it('refreshes the other adapters when one package fails its proof', async () => {
    await publish('forged-printer', '1.0.0', strangerKey)
    await publish('honest-printer', '1.0.0')
    await refreshAdapterCatalogue(placesListing([listEntry('forged-printer', '1.0.0'), listEntry('honest-printer', '1.0.0')]), noPrinterUses)

    expect(getAdapter('forged-printer')).toBeUndefined()
    expect(getAdapter('honest-printer')?.version).toBe('1.0.0')
  })

  it('reads the list once per pass and shares a pass already running', async () => {
    await publish('first-printer', '1.0.0')
    await publish('second-printer', '1.0.0')
    const fetchList = vi.fn(() => Promise.resolve(provedList([listEntry('first-printer', '1.0.0'), listEntry('second-printer', '1.0.0')])))
    const places = placesAnswering(fetchList)

    await refreshAdapterCatalogue(places, noPrinterUses)

    expect(fetchList).toHaveBeenCalledTimes(1)
    expect(getAdapter('second-printer')?.version).toBe('1.0.0')
  })

  it('runs one more pass after the running one for requests that came while it ran, shared by all of them', async () => {
    await publish('late-printer', '1.0.0')
    await publish('late-printer', '1.1.0')
    const listings = [provedList([listEntry('late-printer', '1.0.0')]), provedList([listEntry('late-printer', '1.0.0'), listEntry('late-printer', '1.1.0')])]
    const fetchList = vi.fn(() => Promise.resolve(listings[Math.min(fetchList.mock.calls.length - 1, 1)]))
    const places = placesAnswering(fetchList)

    await Promise.all([refreshAdapterCatalogue(places, noPrinterUses), refreshAdapterCatalogue(places, noPrinterUses), refreshAdapterCatalogue(places, noPrinterUses)])

    expect(fetchList).toHaveBeenCalledTimes(2)
    expect(adapterOfferFor('late-printer')).toEqual({ kind: 'update', version: '1.1.0' })
  })

  it('leaves the catalogue as it was when the whole pass fails', async () => {
    await publish('steady-printer', '1.0.0')
    await refreshAdapterCatalogue(placesListing([listEntry('steady-printer', '1.0.0')]), noPrinterUses)

    await expect(refreshAdapterCatalogue(placesAnswering(() => Promise.reject(new Error('list parser bug'))), noPrinterUses)).resolves.toBeUndefined()
    expect(getAdapter('steady-printer')?.version).toBe('1.0.0')
  })
})
