// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CatalogResult, MergedEntry } from './model'

const userDataDir = mkdtempSync(join(tmpdir(), 'b3-registry-'))
vi.mock('electron', () => ({ app: { getPath: () => userDataDir, getVersion: () => '0.7.8' } }))
vi.mock('@electron-toolkit/utils', () => ({ is: { dev: true } }))

const mocks = vi.hoisted(() => ({ resolveCatalog: vi.fn(), cachedRelease: vi.fn(), stampListingRefreshed: vi.fn() }))

vi.mock('./resolve', () => ({ resolveCatalog: mocks.resolveCatalog }))
vi.mock('./resolve/latest-release', () => ({ cachedRelease: mocks.cachedRelease, fetchLatestRelease: vi.fn() }))
vi.mock('./listing-freshness', () => ({ stampListingRefreshed: mocks.stampListingRefreshed }))

import { configuredSources, loadCatalog, officialRemoteSources } from './index'
import { APP_CHANNELS } from '../channel'
import { normalizeRegistryUrl } from './resolve/url'
import { saveSettings } from '../settings'

const OFFICIAL_URL = 'github:Bespok3d/main-index/index.json'

describe('official source names', () => {
  it('names the second list Staging in the staging and development builds, and the first Live list plainly', () => {
    expect(APP_CHANNELS.map((channel) => officialRemoteSources(channel).map((source) => source.name))).toEqual([
      ['Bespok3d Official'],
      ['Bespok3d Official', 'Bespok3d Official Staging'],
      ['Bespok3d Official', 'Bespok3d Official Staging'],
    ])
  })
})

// configuredSources is the built-in source list. The official remote and the bundled offline copy are
// HARDCODED roots (not user settings), so a stale or empty git-host.json can never drop them; both are
// locked (toggle-off-able in the pane, but never removable). This is the "official source is always
// present" half of the Repositories contract; the pane-level "not removable" half is in the cage test.
describe('configuredSources built-in roots', () => {
  it('always lists the official published list as a locked project source', () => {
    const official = configuredSources().find((source) => source.url === OFFICIAL_URL)
    expect(official).toMatchObject({ trust: 'project', locked: true, label: 'github:Bespok3d/main-index/index.json' })
  })

  it('hands the exact Repositories name to the resolver for every configured root', async () => {
    mocks.resolveCatalog.mockResolvedValue({
      name: 'fixture', publisher: '', updated: '', trust: 'project', plugins: [], collections: [], registries: [], drops: [], failures: [], needsNewerApp: [],
    })
    await loadCatalog()

    expect(mocks.resolveCatalog.mock.calls[0][0]).toEqual(expect.arrayContaining([
      expect.objectContaining({ url: OFFICIAL_URL, sourceName: 'Bespok3d Official' }),
    ]))
  })

  it('uses the unfiltered dev index as a separate named source alongside the main index', () => {
    expect(APP_CHANNELS.map((channel) => officialRemoteSources(channel).map((source) => source.url))).toEqual([
      [OFFICIAL_URL],
      [OFFICIAL_URL, 'github:Bespok3d/main-index/index.json?ref=dev'],
      [OFFICIAL_URL, 'github:Bespok3d/main-index/index.json?ref=dev'],
    ])
    expect(officialRemoteSources(APP_CHANNELS[1])[1]).toMatchObject({
      label: 'github:Bespok3d/main-index/index.json?ref=dev', name: 'Bespok3d Official Staging', trust: 'project', locked: true,
    })
  })

  it('lists the bundled offline copy as a locked project source ahead of the remote', () => {
    const sources = configuredSources()
    expect(sources[0]).toMatchObject({ name: 'Bespok3d Official', trust: 'project', locked: true })
    expect(sources[0].url.endsWith('index.json')).toBe(true)
    expect(sources[1].url).toBe(OFFICIAL_URL)
  })

  it('omits the sideloaded local source until the user has dropped a package', () => {
    expect(configuredSources().some((source) => source.trust === 'any')).toBe(false)
  })

  it('exposes built-in source urls that normalize to themselves (stable disabled-set keys)', () => {
    configuredSources().forEach((source) => {
      const normalized = normalizeRegistryUrl(source.url)
      expect(normalizeRegistryUrl(normalized)).toBe(normalized)
    })
  })
})

// loadCatalog is the ONE seam every reader comes through: the listing, the update badge, the
// notification zone, a single install and the batch update. So what is asserted here is that a release
// the launch pass filed reaches all of them at once, and that the version and the url it hands them
// came from the same release. A version raised on its own would put a badge in front of the owner that
// every install then refuses as older than the entry claims.
const RFID_ASSET = 'https://api.github.com/repos/fixture-owner/rfid-tools/releases/assets/1'
const FRESH_RFID_ASSET = 'https://api.github.com/repos/fixture-owner/rfid-tools/releases/assets/9'

function listed(pluginId: string, version: string, extra: Partial<MergedEntry> = {}): MergedEntry {
  return {
    name: pluginId,
    version,
    download_url: RFID_ASSET,
    trust: 'project',
    signer: 'fixture-publisher',
    registry_url: 'https://fixture-index.invalid/index.json',
    ...extra,
  }
}

function resolvedInto(plugins: MergedEntry[]): CatalogResult {
  return {
    name: 'fixture index', publisher: 'fixture-publisher', updated: '2026-07-29', trust: 'project',
    plugins, collections: [], registries: [], drops: [], failures: [], needsNewerApp: [],
  }
}

beforeEach(() => {
  mocks.resolveCatalog.mockReset()
  mocks.cachedRelease.mockReset()
  mocks.stampListingRefreshed.mockReset()
  mocks.cachedRelease.mockReturnValue(null)
})

// Opening the app and clicking the refresh wheel both read the lists through here, so both count as
// having just checked: the install offer that follows within the hour has nothing to add.
describe('reading the lists is what makes them recent', () => {
  it('records the read when every source answered', async () => {
    mocks.resolveCatalog.mockResolvedValue(resolvedInto([listed('rfid-tools', '0.1.9')]))
    await loadCatalog()

    expect(mocks.stampListingRefreshed).toHaveBeenCalledOnce()
  })

  it('does not record a read that lost a source, so an offline start still gets offered the check', async () => {
    const lostASource = { ...resolvedInto([listed('rfid-tools', '0.1.9')]), failures: [{ url: OFFICIAL_URL, reason: 'network' as const, message: 'no answer' }] }
    mocks.resolveCatalog.mockResolvedValue(lostASource)
    await loadCatalog()

    expect(mocks.stampListingRefreshed).not.toHaveBeenCalled()
  })
})

describe('loadCatalog and the release the launch pass filed', () => {
  it('shows the released version, with the url of that release, in place of what the list published', async () => {
    mocks.resolveCatalog.mockResolvedValue(resolvedInto([listed('rfid-tools', '0.1.9')]))
    mocks.cachedRelease.mockReturnValue({ version: '0.2.0', downloadUrl: FRESH_RFID_ASSET })
    const catalog = await loadCatalog()

    expect(catalog.plugins[0]).toMatchObject({ version: '0.2.0', download_url: FRESH_RFID_ASSET })
  })

  it('keeps the list version when no repo has been asked yet, so a first launch shows the listing itself', async () => {
    mocks.resolveCatalog.mockResolvedValue(resolvedInto([listed('rfid-tools', '0.1.9')]))
    const catalog = await loadCatalog()

    expect(catalog.plugins[0]).toMatchObject({ version: '0.1.9', download_url: RFID_ASSET })
  })

  it('refreshes the variants too, because the badge reads whichever one the channel ceiling allows', async () => {
    const withVariants = listed('rfid-tools', '0.1.9', {
      variants: [listed('rfid-tools', '0.1.9'), listed('rfid-tools', '0.1.8')],
    })
    mocks.resolveCatalog.mockResolvedValue(resolvedInto([withVariants]))
    mocks.cachedRelease.mockReturnValue({ version: '0.2.0', downloadUrl: FRESH_RFID_ASSET })
    const catalog = await loadCatalog()

    expect(catalog.plugins[0].variants?.map((variant) => variant.version)).toEqual(['0.2.0', '0.2.0'])
    expect(catalog.plugins[0].variants?.every((variant) => variant.download_url === FRESH_RFID_ASSET)).toBe(true)
  })

  it('never walks a plugin backwards to a release older than the list published', async () => {
    mocks.resolveCatalog.mockResolvedValue(resolvedInto([listed('rfid-tools', '0.2.0')]))
    mocks.cachedRelease.mockReturnValue({ version: '0.1.9', downloadUrl: FRESH_RFID_ASSET })
    const catalog = await loadCatalog()

    expect(catalog.plugins[0]).toMatchObject({ version: '0.2.0', download_url: RFID_ASSET })
  })

  it('leaves an entry a list publishes as stable on its stable version when the repo released a prerelease', async () => {
    mocks.resolveCatalog.mockResolvedValue(resolvedInto([listed('rfid-tools', '0.1.9', { channel: 'stable' })]))
    mocks.cachedRelease.mockReturnValue({ version: '0.2.0-rc.1', downloadUrl: FRESH_RFID_ASSET })
    const catalog = await loadCatalog()

    expect(catalog.plugins[0]).toMatchObject({ version: '0.1.9', download_url: RFID_ASSET })
  })

  it('still reports the sources pane, so the refresh cannot cost the Repositories list its rows', async () => {
    mocks.resolveCatalog.mockResolvedValue(resolvedInto([listed('rfid-tools', '0.1.9')]))
    const catalog = await loadCatalog()

    expect(catalog.sources.length).toBe(configuredSources().length)
  })
})

describe('catalog refresh keeps each alternative bound to its source evidence', () => {
  it('does not overwrite each refreshed alternative source trust or signer', async () => {
    const live = listed('rfid-tools', '0.1.9', { registry_url: OFFICIAL_URL, trust: 'project', signer: 'Bespok3d' })
    const tier = listed('rfid-tools', '0.1.9', {
      registry_url: 'github:Bespok3d/main-index/index.json?ref=dev', trust: 'unknown', signer: null,
    })
    mocks.resolveCatalog.mockResolvedValue(resolvedInto([{ ...live, variants: [live, tier] }]))
    const catalog = await loadCatalog()

    expect(catalog.plugins[0].variants?.map((variant) => [variant.registry_url, variant.trust, variant.signer])).toEqual([
      [OFFICIAL_URL, 'project', 'Bespok3d'],
      ['github:Bespok3d/main-index/index.json?ref=dev', 'unknown', null],
    ])
  })
})

// A source switched off in the Repositories pane never reaches the resolver, so nothing it lists can
// be offered as an update. The settings live in this test's temporary user-data folder.
describe('a switched-off source', () => {
  it('is left out of the lists the catalog reads', async () => {
    mocks.resolveCatalog.mockResolvedValue(resolvedInto([]))
    saveSettings({ disabledSources: [OFFICIAL_URL] })
    await loadCatalog().finally(() => saveSettings({ disabledSources: [] }))
    const readUrls = mocks.resolveCatalog.mock.calls[0][0].map((ref: { url: string }) => ref.url)

    expect(readUrls).not.toContain(OFFICIAL_URL)
    expect(readUrls).toContain(configuredSources()[0].url)
  })
})

describe('loadCatalog app version', () => {
  it('hands the running app version to the resolver, so it can hold back what this app is too old for', async () => {
    mocks.resolveCatalog.mockResolvedValue(resolvedInto([]))
    await loadCatalog()
    expect(mocks.resolveCatalog.mock.calls.at(-1)?.[4]).toBe('0.7.8')
  })
})
