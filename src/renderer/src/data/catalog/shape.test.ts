// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { docFor, indexToPlugins, indexToCollections } from './shape'
import { isLocalRegistry } from './local-source'
import { makeIndexEntry, makeCollectionEntry } from '../../test/fixtures'
import type { IndexEntry, SourceRow } from '../types'

// docFor reads the docs the app bundles at build time from the sibling plugins/ tree, so this case can
// only run where u1-hw-camera sits beside this repo.
const NO_HW_CAMERA_DOCS = Object.keys(import.meta.glob('../../../../../../plugins/u1-hw-camera/**/doc/README.md')).length === 0

describe('source names on offered versions', () => {
  it('keeps the readable Staging source name despite both branches using index.json', () => {
    const liveUrl = 'github:Bespok3d/main-index/index.json'
    const prereleaseUrl = 'github:Bespok3d/main-index/index.json?ref=dev'
    const sources: SourceRow[] = [
      { url: liveUrl, label: liveUrl, name: 'Bespok3d Official', trust: 'project', locked: true, enabled: true, status: 'ok', pluginCount: 1, error: null, reason: null },
      { url: prereleaseUrl, label: prereleaseUrl, name: 'Bespok3d Official prerelease', trust: 'project', locked: true, enabled: true, status: 'ok', pluginCount: 1, error: null, reason: null },
    ]
    const live = makeIndexEntry({ registry_url: liveUrl, source_name: 'Bespok3d Official' })
    const prerelease = makeIndexEntry({ registry_url: prereleaseUrl, source_name: 'Bespok3d Official prerelease', version: '1.1.0-pre' })
    const [plugin] = indexToPlugins([{ ...live, variants: [live, prerelease] }], sources)

    expect(plugin.sources.map((source) => source.label)).toEqual(['Bespok3d Official', 'Bespok3d Official prerelease'])
  })

  it('never turns an unmatched registry address into a display label', () => {
    const [plugin] = indexToPlugins([
      makeIndexEntry({ registry_url: 'github:example-publisher/plugin-repo/index.json' }),
    ], [])

    expect(plugin.sources[0].label).toBe('')
  })

  it('uses the configured source name even when a nested list serves the plugin bytes', () => {
    const liveUrl = 'github:Bespok3d/main-index/index.json'
    const childUrl = 'github:Bespok3d/u1-base/index.json'
    const [plugin] = indexToPlugins([
      makeIndexEntry({ registry_url: childUrl, source_url: liveUrl, source_name: 'Bespok3d Official' }),
    ], [{ url: liveUrl, label: liveUrl, name: 'Bespok3d Official', trust: 'project', locked: true,
      enabled: true, status: 'ok', pluginCount: 1, error: null, reason: null }])

    expect(plugin.sources[0]).toMatchObject({ registryUrl: childUrl, label: 'Bespok3d Official' })
  })
})

describe('docFor', () => {
  // camera-hw-accel lives in plugins/u1-hw-camera/plugin/, so its directory name ("plugin") differs
  // from its manifest .name. Docs must key by manifest .name (the plugin identity), or its Doc tab
  // never appears. This guards that the dir-name-vs-manifest-name mismatch resolves correctly.
  it.skipIf(NO_HW_CAMERA_DOCS)('resolves a doc by manifest name even when the plugin directory is named differently', () => {
    const doc = docFor('camera-hw-accel')
    expect(doc).toBeTruthy()
    expect(doc).toContain('Camera HW Accel')
  })

  it('does not key a doc by the plugin directory name', () => {
    expect(docFor('plugin')).toBeUndefined()
  })
})

describe('isLocalRegistry', () => {
  it('marks an on-disk bundled index as local', () => {
    expect(isLocalRegistry('/Users/dev/Bespok3d/dist/plugins/index.json')).toBe(true)
  })

  it('does not mark a published GitHub list as local', () => {
    expect(isLocalRegistry('github:Bespok3d/main-index/index.json')).toBe(false)
  })

  it('does not mark an http(s) list as local', () => {
    expect(isLocalRegistry('https://example.test/index.json')).toBe(false)
  })
})

// Each listed version carries the settings its own entry declares. For a package on this machine that
// entry was built from the package's manifest, so this is how an experimental build's extra settings
// reach the panel at all.
describe('the settings each listed version carries', () => {
  it('gives every version its own settings, not only the merged entry', () => {
    const merged = makeIndexEntry({
      name: 'camera-hw-accel',
      config: [{ key: 'port', label: 'Port', type: 'number', scope: 'printer' }],
      variants: [
        makeIndexEntry({ name: 'camera-hw-accel', registry_url: 'github:Bespok3d/main-index/index.json', config: [{ key: 'port', label: 'Port', type: 'number', scope: 'printer' }] }),
        makeIndexEntry({ name: 'camera-hw-accel', registry_url: '/Users/dev/local/index.json', config: [{ key: 'exposure', label: 'Exposure', type: 'text', scope: 'printer' }] }),
      ],
    })
    const [plugin] = indexToPlugins([merged], [])

    expect(plugin?.sources.map((source) => source.config?.map((field) => field.key))).toEqual([['port'], ['exposure']])
  })

  it('leaves a version that declares no settings without any', () => {
    const [plugin] = indexToPlugins([makeIndexEntry({ name: 'camera-hw-accel' })], [])

    expect(plugin?.sources[0]?.config).toBeUndefined()
  })
})

// The same plugin listed by two lists shows one row, and the row is the version that won the merge,
// not always the version the app offers. A change of shape is declared by the version that carries it,
// so the terms have to reach the version they were written for or the offer reads as a plain update.
describe('the change of shape each listed version declares', () => {
  it('gives the version that declares it its own terms, not only the merged entry', () => {
    const merged = makeIndexEntry({
      name: 'rfid-ntag',
      variants: [
        makeIndexEntry({ name: 'rfid-ntag', version: '0.1.12', registry_url: 'github:Bespok3d/main-index/index.json' }),
        makeIndexEntry({ name: 'rfid-ntag', version: '0.1.14', registry_url: '/Users/dev/local/index.json', migration: { until_version: '0.1.14', requires_daemon: '0.14.2', summary: 'The base layer holds those files now.' } }),
      ],
    })
    const [plugin] = indexToPlugins([merged], [])

    expect(plugin?.migration).toBeUndefined()
    expect(plugin?.sources[0]?.migration).toBeUndefined()
    expect(plugin?.sources[1]?.migration).toEqual({ fromVersion: undefined, untilVersion: '0.1.14', requiresDaemon: '0.14.2', summary: 'The base layer holds those files now.' })
  })
})

// The row describes the most trusted version, which is not always the one the user picks: a newer
// build from a less trusted source must still show its own About, Doc and Changelog.
describe('the About and docs each listed version publishes', () => {
  it('gives each version its own About and its own released doc addresses', () => {
    const releasedDoc = 'https://github.com/Bespok3d/demo/releases/download/v0.1.1/README.md'
    const merged = makeIndexEntry({
      variants: [
        makeIndexEntry({ version: '0.1.1', description: 'What 0.1.1 does', doc_url: releasedDoc }),
        makeIndexEntry({ version: '0.2.0', registry_url: '/Users/dev/local/index.json', description: 'What 0.2.0 does', doc_url: 'demo/doc/README.md' }),
      ],
    })
    const [plugin] = indexToPlugins([merged], [])

    expect(plugin?.sources[0]).toMatchObject({ description: 'What 0.1.1 does', docUrl: releasedDoc })
    expect(plugin?.sources[1]).toMatchObject({ description: 'What 0.2.0 does', docUrl: undefined })
  })
})

// A store page must show the words of the version it is offering. The publisher's build rewrites these
// fields to the docs released beside the package; only that form can be read at runtime, so a source
// path or a link for a human to click must not be handed to the fetch as if it were one.
describe('the runtime-readable release notes', () => {
  it('carries the notes and the README released with the offered version', () => {
    const released = makeIndexEntry({
      doc_url: 'https://api.github.com/repos/Bespok3d/u1-hw-camera/releases/assets/41',
      changelog_url: 'https://api.github.com/repos/Bespok3d/u1-hw-camera/releases/assets/42',
    })
    const [plugin] = indexToPlugins([released], [])
    expect(plugin?.docUrl).toBe('https://api.github.com/repos/Bespok3d/u1-hw-camera/releases/assets/41')
    expect(plugin?.changelogUrl).toBe('https://api.github.com/repos/Bespok3d/u1-hw-camera/releases/assets/42')
  })

  it('carries the notes at the durable tag-and-filename address a public publisher\'s build emits', () => {
    const released = makeIndexEntry({
      doc_url: 'https://github.com/Bespok3d/u1-hw-camera/releases/download/camera-hw-accel-v0.1.10/camera-hw-accel-0.1.10-README.md',
      changelog_url: 'https://github.com/Bespok3d/u1-hw-camera/releases/download/camera-hw-accel-v0.1.10/camera-hw-accel-0.1.10-CHANGELOG.md',
    })
    const [plugin] = indexToPlugins([released], [])
    expect(plugin?.docUrl).toBe('https://github.com/Bespok3d/u1-hw-camera/releases/download/camera-hw-accel-v0.1.10/camera-hw-accel-0.1.10-README.md')
    expect(plugin?.changelogUrl).toBe('https://github.com/Bespok3d/u1-hw-camera/releases/download/camera-hw-accel-v0.1.10/camera-hw-accel-0.1.10-CHANGELOG.md')
  })

  it('does not offer a source path or a browse link as something to read', () => {
    const unreleased = makeIndexEntry({
      doc_url: 'https://github.com/Bespok3d/u1-hw-camera/blob/main/plugin/doc/README.md',
      changelog_url: 'camera-hw-accel/doc/CHANGELOG.md',
    })
    const [plugin] = indexToPlugins([unreleased], [])
    expect(plugin?.docUrl).toBeUndefined()
    expect(plugin?.changelogUrl).toBeUndefined()
  })

  it('carries a collection\'s released notes the same way', () => {
    const [collection] = indexToCollections([makeCollectionEntry({
      changelog_url: 'https://api.github.com/repos/Bespok3d/main-index/releases/assets/7',
    })])
    expect(collection?.changelogUrl).toBe('https://api.github.com/repos/Bespok3d/main-index/releases/assets/7')
  })
})

describe('indexToPlugins author + sw_version', () => {
  it('maps author and sw_version onto the plugin and its source variant', () => {
    const [plugin] = indexToPlugins([makeIndexEntry({ author: 'bespoked', sw_version: '1.37.2' })], [])
    expect(plugin.author).toBe('bespoked')
    expect(plugin.swVersion).toBe('1.37.2')
    expect(plugin.sources[0].swVersion).toBe('1.37.2')
  })

  it('leaves author and sw_version undefined for a plugin that carries neither', () => {
    const [plugin] = indexToPlugins([makeIndexEntry()], [])
    expect(plugin.author).toBeUndefined()
    expect(plugin.swVersion).toBeUndefined()
    expect(plugin.sources[0].swVersion).toBeUndefined()
  })
})

describe('indexToCollections', () => {
  it('maps author onto the collection (collections carry no sw_version)', () => {
    const [collection] = indexToCollections([makeCollectionEntry({ author: 'bespoked' })])
    expect(collection.author).toBe('bespoked')
  })

  it('maps a collection wire entry to the camelCase Collection, members passthrough', () => {
    const [collection] = indexToCollections([makeCollectionEntry({ printer_specific: true })])
    expect(collection.id).toBe('demo-collection')
    expect(collection.name).toBe('demo-collection')
    expect(collection.title).toBe('Demo Collection')
    expect(collection.printerSpecific).toBe(true)
    expect(collection.members).toEqual([{ id: 'demo', version: '>=1.0.0' }])
  })

  it('loads the changelog markdown only when changelog_url is present', () => {
    const [withChangelog] = indexToCollections([makeCollectionEntry({ changelog_url: 'demo-collection/doc/CHANGELOG.md' })])
    const [without] = indexToCollections([makeCollectionEntry()])
    // No real bundled doc for the demo fixture, so changelogFor returns undefined either way; the
    // branch under test is that the changelog_url gate is honored (no throw, no plugin-doc bleed).
    expect(withChangelog.changelog).toBeUndefined()
    expect(without.changelog).toBeUndefined()
  })

  it('marks a collection from a local dev index as local', () => {
    const [collection] = indexToCollections([makeCollectionEntry({ registry_url: '/Users/dev/dist/plugins/index.json' })])
    expect(collection.local).toBe(true)
  })
})

// The licence link and the attributions text are the only doc-shaped fields the store never fetches
// and never opens the package for: whatever the list entry states is what the Licence tab shows.
describe('the licence facts carried on the list entry', () => {
  it('carries the licence link and the attributions text straight through to the plugin', () => {
    const link = 'https://github.com/Bespok3d/u1-hw-camera/blob/main/plugin/doc/LICENSE'
    const credits = '# Attributions\n\nUpstream: go2rtc, MIT.\n'
    const [plugin] = indexToPlugins([makeIndexEntry({ license_url: link, attributions: credits })], [])
    expect(plugin.licenseUrl).toBe(link)
    expect(plugin.attributions).toBe(credits)
  })

  it('leaves both unset for an entry from a list that states neither', () => {
    const [plugin] = indexToPlugins([makeIndexEntry()], [])
    expect(plugin.licenseUrl).toBeUndefined()
    expect(plugin.attributions).toBeUndefined()
  })
})

describe('indexToPlugins fingerprint', () => {
  it('carries the published build fingerprint onto the source variant', () => {
    const [plugin] = indexToPlugins([makeIndexEntry({ fingerprint: 'published-fp' })], [])
    expect(plugin.sources[0].fingerprint).toBe('published-fp')
  })

  it('leaves the fingerprint undefined for an entry that carries none', () => {
    const [plugin] = indexToPlugins([makeIndexEntry()], [])
    expect(plugin.sources[0].fingerprint).toBeUndefined()
  })
})

describe('a plugin whose service runs as root', () => {
  it('carries the list\'s root flag onto the plugin', () => {
    const [plugin] = indexToPlugins([makeIndexEntry({ declares_root: true })], [])

    expect(plugin.declaresRoot).toBe(true)
  })

  it('keeps a list built before the flag existed apart from one that says no root', () => {
    const [unstamped] = indexToPlugins([makeIndexEntry()], [])
    const [confined] = indexToPlugins([makeIndexEntry({ declares_root: false })], [])

    expect(unstamped.declaresRoot).toBeUndefined()
    expect(confined.declaresRoot).toBe(false)
  })

  it('reads a malformed flag as the list not saying', () => {
    const malformed = { declares_root: 'false' } as unknown as Partial<IndexEntry>
    const [plugin] = indexToPlugins([makeIndexEntry(malformed)], [])

    expect(plugin.declaresRoot).toBeUndefined()
  })

  it('keeps each version\'s own root flag, since one version can run as root and another not', () => {
    const published = makeIndexEntry({ version: '1.0.0' })
    const localBuild = makeIndexEntry({ version: '1.1.0', registry_url: '/Users/dev/local/index.json', declares_root: true })
    const [plugin] = indexToPlugins([{ ...published, variants: [published, localBuild] }], [])

    expect(plugin.sources.map((source) => source.declaresRoot)).toEqual([undefined, true])
  })
})
