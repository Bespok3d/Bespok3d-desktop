// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Which settings the panel shows depends on WHICH version the user picked. A published list states one
// set of settings for the whole plugin; a package on this machine states its own in its own manifest,
// and an experimental build that carries extra settings is unusable unless those are the ones offered.
import { describe, it, expect } from 'vitest'
import { makePlugin, makeSource } from '../../../test/fixtures'
import type { PluginConfigField } from '../../../data/types'
import { daemonFloorVerdict, headRootFlag, isSameChannelUpdate, isSideloadedSource, pluginAsPickedVersion } from './derive'

const LISTED_FIELD: PluginConfigField = { key: 'port', label: 'Port', type: 'number', scope: 'printer' }
const EXPERIMENTAL_FIELD: PluginConfigField = { key: 'exposure', label: 'Exposure', type: 'text', scope: 'printer' }

describe('the settings the picked version offers', () => {
  it('shows the settings a package on this machine declares, not the ones the list published', () => {
    const plugin = makePlugin({ config: [LISTED_FIELD] })
    const dropped = makeSource({ registryUrl: '/Users/dev/local/index.json', local: true, config: [LISTED_FIELD, EXPERIMENTAL_FIELD] })

    expect(pluginAsPickedVersion(plugin, dropped).config).toEqual([LISTED_FIELD, EXPERIMENTAL_FIELD])
  })

  it('keeps the published settings when the picked version came from a list', () => {
    const plugin = makePlugin({ config: [LISTED_FIELD] })
    const published = makeSource({ config: [EXPERIMENTAL_FIELD] })

    expect(pluginAsPickedVersion(plugin, published).config).toEqual([LISTED_FIELD])
  })

  it('keeps the published settings when a local package declares none of its own', () => {
    const plugin = makePlugin({ config: [LISTED_FIELD] })
    const dropped = makeSource({ registryUrl: '/Users/dev/local/index.json', local: true })

    expect(pluginAsPickedVersion(plugin, dropped).config).toEqual([LISTED_FIELD])
  })

  it('leaves the plugin alone when no version is picked yet', () => {
    const plugin = makePlugin({ config: [LISTED_FIELD] })

    expect(pluginAsPickedVersion(plugin, undefined)).toBe(plugin)
  })
})

const LISTED_DOC = 'https://github.com/Bespok3d/demo/releases/download/v0.1.1/README.md'
const LISTED_NOTES = 'https://github.com/Bespok3d/demo/releases/download/v0.1.1/CHANGELOG.md'

describe('the About, Doc and Changelog the picked version shows', () => {
  it('shows a newer build on this machine with its own About and the copies bundled with the app', () => {
    const plugin = makePlugin({ description: 'What 0.1.1 does', docUrl: LISTED_DOC, changelogUrl: LISTED_NOTES })
    const devBuild = makeSource({ registryUrl: '/Users/dev/local/index.json', local: true, version: '0.2.0', description: 'What 0.2.0 does' })

    expect(pluginAsPickedVersion(plugin, devBuild)).toMatchObject({ description: 'What 0.2.0 does', docUrl: undefined, changelogUrl: undefined })
  })

  it('shows the Doc and Changelog a published version released with itself', () => {
    const plugin = makePlugin({ docUrl: LISTED_DOC, changelogUrl: LISTED_NOTES })
    const newerDoc = 'https://github.com/Bespok3d/demo/releases/download/v0.2.0/README.md'
    const newerNotes = 'https://github.com/Bespok3d/demo/releases/download/v0.2.0/CHANGELOG.md'
    const published = makeSource({ version: '0.2.0', docUrl: newerDoc, changelogUrl: newerNotes })

    expect(pluginAsPickedVersion(plugin, published)).toMatchObject({ docUrl: newerDoc, changelogUrl: newerNotes })
  })

  it('keeps the listed About when the picked version states none', () => {
    const plugin = makePlugin({ description: 'What 0.1.1 does' })

    expect(pluginAsPickedVersion(plugin, makeSource()).description).toBe('What 0.1.1 does')
    expect(pluginAsPickedVersion(plugin, makeSource({ local: true, description: '' })).description).toBe('What 0.1.1 does')
  })
})

// The card and the install path must give the same answer: a card that offers a package the install
// then refuses is worse than either answer on its own.
describe('the compatibility verdict the card shows', () => {
  it('blocks with both versions when the printer reports a daemon below the floor', () => {
    const plugin = { ...makePlugin({ id: 'spoolman' }), minDaemonVersion: '0.12.22' }

    expect(daemonFloorVerdict(plugin, '0.12.19')).toEqual({ floorUnmet: { required: '0.12.22', running: '0.12.19' }, versionUnknown: false })
  })

  it('lets a printer at the floor through', () => {
    const plugin = { ...makePlugin({ id: 'spoolman' }), minDaemonVersion: '0.12.22' }

    expect(daemonFloorVerdict(plugin, '0.12.22')).toEqual({ floorUnmet: null, versionUnknown: false })
  })

  it('warns rather than blocks when the printer never said what it runs', () => {
    const plugin = { ...makePlugin({ id: 'spoolman' }), minDaemonVersion: '0.12.22' }

    expect(daemonFloorVerdict(plugin, undefined)).toEqual({ floorUnmet: null, versionUnknown: true })
    expect(daemonFloorVerdict(plugin, '0.0.0')).toEqual({ floorUnmet: null, versionUnknown: true })
  })

  it('asks nothing of a plugin that declares no floor', () => {
    expect(daemonFloorVerdict(makePlugin({ id: 'idle-timeout' }), undefined)).toEqual({ floorUnmet: null, versionUnknown: false })
  })
})

describe('whether the picked version runs as root', () => {
  it('names the picked version\'s root flag, not the catalog row\'s', () => {
    const plugin = makePlugin({ declaresRoot: false })
    const rootBuild = makeSource({ declaresRoot: true })

    expect(pluginAsPickedVersion(plugin, rootBuild).declaresRoot).toBe(true)
  })

  it('clears the catalog row\'s root flag when the picked version runs as another user', () => {
    const plugin = makePlugin({ declaresRoot: true })
    const confinedBuild = makeSource({ declaresRoot: false })

    expect(pluginAsPickedVersion(plugin, confinedBuild).declaresRoot).toBe(false)
  })
})

describe('the root chip beside the installed version', () => {
  const confinedInstalled = makeSource({ version: '1.0.0', declaresRoot: false })
  const rootNewer = makeSource({ version: '2.0.0', channel: 'testing', declaresRoot: true })
  const plugin = makePlugin({ sources: [rootNewer, confinedInstalled] })

  it('names the installed version\'s flag, not the flag of the version picked in Versions', () => {
    const picked = pluginAsPickedVersion(plugin, rootNewer)

    expect(headRootFlag(plugin, picked, { version: '1.0.0', source: confinedInstalled.registryUrl })).toBe(false)
  })

  it('reads as a maybe when the list no longer offers the installed version', () => {
    const picked = pluginAsPickedVersion(plugin, confinedInstalled)

    expect(headRootFlag(plugin, picked, { version: '0.9.0', source: confinedInstalled.registryUrl })).toBeUndefined()
  })

  it('does not take the flag of the same version from another list', () => {
    const picked = pluginAsPickedVersion(plugin, confinedInstalled)

    expect(headRootFlag(plugin, picked, { version: '1.0.0', source: 'https://example.org/other-index.json' })).toBeUndefined()
  })

  it('takes the installed build over a prerelease of the same release listed first', () => {
    const rootPrerelease = makeSource({ version: '1.0.0-beta.1', channel: 'testing', declaresRoot: true })
    const listing = makePlugin({ sources: [rootPrerelease, confinedInstalled] })
    const picked = pluginAsPickedVersion(listing, rootPrerelease)

    expect(headRootFlag(listing, picked, { version: '1.0.0', source: confinedInstalled.registryUrl })).toBe(false)
  })

  it('reads as a maybe when only the stable build of an installed prerelease is listed', () => {
    const picked = pluginAsPickedVersion(plugin, confinedInstalled)

    expect(headRootFlag(plugin, picked, { version: '1.0.0-beta.1', source: confinedInstalled.registryUrl })).toBeUndefined()
  })

  it('matches the installed build when only its build tag differs', () => {
    const picked = pluginAsPickedVersion(plugin, rootNewer)

    expect(headRootFlag(plugin, picked, { version: '1.0.0+dev.3a7f1c2', source: confinedInstalled.registryUrl })).toBe(false)
  })

  it('reads as a maybe when the printer does not name the installed version', () => {
    const picked = pluginAsPickedVersion(plugin, rootNewer)

    expect(headRootFlag(plugin, picked, { source: confinedInstalled.registryUrl })).toBeUndefined()
  })

  it('names the picked version when nothing is installed', () => {
    const picked = pluginAsPickedVersion(plugin, rootNewer)

    expect(headRootFlag(plugin, picked, null)).toBe(true)
  })
})

describe('which version files the user put on this machine', () => {
  it('is a local file of unknown trust', () => {
    expect(isSideloadedSource(makeSource({ local: true, trust: 'any' }))).toBe(true)
  })

  it('is not a build that ships inside the app', () => {
    expect(isSideloadedSource(makeSource({ local: true, trust: 'project' }))).toBe(false)
  })

  it('is not a published version', () => {
    expect(isSideloadedSource(makeSource({ trust: 'any' }))).toBe(false)
  })
})

describe('whether the picked version is an update on the installed channel', () => {
  const plugin = makePlugin({ sources: [makeSource({ version: '1.1.0' }), makeSource({ version: '1.2.0', channel: 'testing' })] })
  const installedStable = { installedSource: plugin.sources[0].registryUrl, installedChannel: 'stable' as const, installedVersion: '1.0.0' }

  it('is an update when it is newer on the same channel', () => {
    expect(isSameChannelUpdate(plugin, plugin.sources[0], installedStable)).toBe(true)
  })

  it('is a switch, not an update, when it is on another channel', () => {
    expect(isSameChannelUpdate(plugin, plugin.sources[1], installedStable)).toBe(false)
  })

  it('is no update when it is the installed version', () => {
    expect(isSameChannelUpdate(plugin, plugin.sources[0], { ...installedStable, installedVersion: '1.1.0' })).toBe(false)
  })

  it('reads the channel from the installed list when the printer did not record it', () => {
    expect(isSameChannelUpdate(plugin, plugin.sources[0], { installedSource: plugin.sources[0].registryUrl, installedVersion: '1.0.0' })).toBe(true)
  })

  it('is no update when the printer did not report its version, even if the picked one is newer than the list', () => {
    const olderListed = makePlugin({ sources: [makeSource({ version: '1.0.0' }), makeSource({ version: '1.1.0', registryUrl: 'https://mirror.example/index.json' })] })

    expect(isSameChannelUpdate(olderListed, olderListed.sources[1], { installedSource: olderListed.sources[0].registryUrl, installedChannel: 'stable' })).toBe(false)
  })

  it('is no update when nothing is picked', () => {
    expect(isSameChannelUpdate(plugin, undefined, installedStable)).toBe(false)
  })
})
