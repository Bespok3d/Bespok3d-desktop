// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Shipped live in 0.7.7: the org list carried third-party plugins, and every one of them showed as a
// project plugin signed by Bespok3d, because the list's tier reached every entry.
import { describe, expect, it, vi } from 'vitest'
import { resolveCatalog } from './index'
import { DEFAULT_LIMITS } from '../model'
import type { FetchedRegistry, IndexEntry, RegistryIndex, RegistryRef, SignatureCheck } from '../model'

const ORG_FINGERPRINT = 'a'.repeat(40)
const THIRD_PARTY_FINGERPRINT = 'b'.repeat(40)
const THIRD_PARTY_ACCOUNT = 'example-publisher'
const ORG_SIGNATURE: SignatureCheck = { proof: 'signed', fingerprint: ORG_FINGERPRINT.toUpperCase(), signer: 'Bespok3d', tier: 'project' }
const ORG_ROOT: RegistryRef = { url: 'github:Bespok3d/main-index/index.json', trust: 'project', locked: true }
const NO_APP_FLOOR = null

function silentLog(): void {}

function thirdPartyPlugin(name = 'example-scheduler'): IndexEntry {
  return {
    name,
    version: '1.0.0',
    publisher: THIRD_PARTY_FINGERPRINT,
    download_url: `https://api.github.com/repos/${THIRD_PARTY_ACCOUNT}/${name}/releases/assets/1`,
  }
}

function orgPlugin(): IndexEntry {
  return { name: 'example-org-plugin', version: '1.0.0', publisher: ORG_FINGERPRINT, download_url: 'https://github.com/Bespok3d/example-org-plugin/releases/download/v1/example.b3' }
}

function orgIndex(plugins: IndexEntry[], collections: IndexEntry[] = []): RegistryIndex {
  return { schema_version: 1, name: 'Bespok3d Official', publisher: ORG_FINGERPRINT, updated: '2026-12-07', plugins, collections, lists: [] }
}

function fetcherServing(index: RegistryIndex, signature: SignatureCheck) {
  return async (ref: RegistryRef): Promise<FetchedRegistry> => ({ ref, index, fromCache: false, signature })
}

function keySiteAnswering(publishedKey: string | null) {
  return vi.fn(async () => publishedKey)
}

describe('the badge of a third-party plugin inside the org list', () => {
  it('shows a third-party plugin whose key its account publishes as community, signed by that account', async () => {
    const keySite = keySiteAnswering('armored third-party key')
    const result = await resolveCatalog([ORG_ROOT], fetcherServing(orgIndex([thirdPartyPlugin()]), ORG_SIGNATURE), DEFAULT_LIMITS, silentLog, NO_APP_FLOOR, keySite)
    expect(result.plugins[0]).toMatchObject({ trust: 'community', signer: THIRD_PARTY_ACCOUNT })
    expect(keySite).toHaveBeenCalledWith({ host: 'github', account: THIRD_PARTY_ACCOUNT }, THIRD_PARTY_FINGERPRINT)
  })

  it('shows a third-party plugin whose key is not found as unknown, signed by nobody', async () => {
    const result = await resolveCatalog([ORG_ROOT], fetcherServing(orgIndex([thirdPartyPlugin()]), ORG_SIGNATURE), DEFAULT_LIMITS, silentLog, NO_APP_FLOOR, keySiteAnswering(null))
    expect(result.plugins[0]).toMatchObject({ trust: 'unknown', signer: null })
  })

  it('shows unknown and logs the reason when the key lookup itself fails', async () => {
    const log = vi.fn()
    const keySite = vi.fn(async () => Promise.reject(new Error('offline')))
    const result = await resolveCatalog([ORG_ROOT], fetcherServing(orgIndex([thirdPartyPlugin()]), ORG_SIGNATURE), DEFAULT_LIMITS, log, NO_APP_FLOOR, keySite)
    expect(result.plugins[0]).toMatchObject({ trust: 'unknown', signer: null })
    expect(log).toHaveBeenCalledWith(expect.stringContaining('offline'))
  })

  it('attributes a third-party collection the same way', async () => {
    const thirdPartyCollection = { ...thirdPartyPlugin(), name: 'example-pack', members: [] }
    const result = await resolveCatalog([ORG_ROOT], fetcherServing(orgIndex([], [thirdPartyCollection]), ORG_SIGNATURE), DEFAULT_LIMITS, silentLog, NO_APP_FLOOR, keySiteAnswering('armored third-party key'))
    expect(result.collections[0]).toMatchObject({ trust: 'community', signer: THIRD_PARTY_ACCOUNT })
  })
})

describe('when the key of a plugin inside the org list is looked up', () => {
  it('looks a publisher key up once for all the plugins that share it', async () => {
    const keySite = keySiteAnswering('armored third-party key')
    const plugins = [thirdPartyPlugin('example-park'), thirdPartyPlugin('example-usb')]
    const result = await resolveCatalog([ORG_ROOT], fetcherServing(orgIndex(plugins), ORG_SIGNATURE), DEFAULT_LIMITS, silentLog, NO_APP_FLOOR, keySite)
    expect(result.plugins.map((plugin) => plugin.trust)).toEqual(['community', 'community'])
    expect(keySite).toHaveBeenCalledTimes(1)
  })

  it('keeps an org plugin at project, signed by Bespok3d, without any key lookup', async () => {
    const keySite = keySiteAnswering(null)
    const result = await resolveCatalog([ORG_ROOT], fetcherServing(orgIndex([orgPlugin()]), ORG_SIGNATURE), DEFAULT_LIMITS, silentLog, NO_APP_FLOOR, keySite)
    expect(result.plugins[0]).toMatchObject({ trust: 'project', signer: 'Bespok3d' })
    expect(keySite).not.toHaveBeenCalled()
  })

  it('shows a third-party plugin with no account to look under as unknown, without a lookup', async () => {
    const keySite = keySiteAnswering('armored third-party key')
    const hostless = { ...thirdPartyPlugin(), download_url: 'https://downloads.example/scheduler.b3' }
    const result = await resolveCatalog([ORG_ROOT], fetcherServing(orgIndex([hostless]), ORG_SIGNATURE), DEFAULT_LIMITS, silentLog, NO_APP_FLOOR, keySite)
    expect(result.plugins[0]).toMatchObject({ trust: 'unknown', signer: null })
    expect(keySite).not.toHaveBeenCalled()
  })

  it('leaves an unsigned list alone: its plugins already read unknown', async () => {
    const keySite = keySiteAnswering('armored third-party key')
    const result = await resolveCatalog([ORG_ROOT], fetcherServing(orgIndex([thirdPartyPlugin()]), { proof: 'unsigned' }), DEFAULT_LIMITS, silentLog, NO_APP_FLOOR, keySite)
    expect(result.plugins[0]).toMatchObject({ trust: 'unknown', signer: null })
    expect(keySite).not.toHaveBeenCalled()
  })

})
