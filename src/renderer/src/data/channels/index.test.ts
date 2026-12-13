// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { allowsChannel, effectiveVariant, publishedChannels, availableVersion, isChannelVisible, isListed, listedVariant } from './index'
import { makePlugin, makeSource } from '../../test/fixtures'

describe('allowsChannel', () => {
  it('admits the ceiling channel and every stabler one', () => {
    expect(allowsChannel('rc', 'lts')).toBe(true)
    expect(allowsChannel('rc', 'stable')).toBe(true)
    expect(allowsChannel('rc', 'rc')).toBe(true)
  })

  it('rejects channels riskier than the ceiling', () => {
    expect(allowsChannel('rc', 'testing')).toBe(false)
    expect(allowsChannel('rc', 'experiment')).toBe(false)
    expect(allowsChannel('stable', 'rc')).toBe(false)
  })
})

describe('effectiveVariant', () => {
  it('picks the newest variant at or stabler than the ceiling', () => {
    const plugin = makePlugin({
      sources: [
        makeSource({ registryUrl: 's', channel: 'stable', version: '1.0.0' }),
        makeSource({ registryUrl: 's', channel: 'experiment', version: '2.0.0' }),
      ],
    })
    expect(effectiveVariant(plugin, 'stable')?.version).toBe('1.0.0')
    expect(effectiveVariant(plugin, 'experiment')?.version).toBe('2.0.0')
  })

  it('still offers a stable-only plugin under a riskier ceiling', () => {
    const plugin = makePlugin({ sources: [makeSource({ channel: 'stable', version: '1.2.3' })] })
    expect(effectiveVariant(plugin, 'experiment')?.channel).toBe('stable')
  })

  it('returns undefined when nothing is at or below the ceiling', () => {
    const plugin = makePlugin({ sources: [makeSource({ channel: 'experiment', version: '1.0.0' })] })
    expect(effectiveVariant(plugin, 'stable')).toBeUndefined()
  })
})

describe('effectiveVariant: disabled channels and tie-breaks', () => {
  it('excludes a channel the user explicitly disabled', () => {
    const plugin = makePlugin({
      sources: [
        makeSource({ registryUrl: 'a', channel: 'lts', version: '1.0.0' }),
        makeSource({ registryUrl: 'b', channel: 'stable', version: '1.1.0' }),
      ],
    })
    expect(effectiveVariant(plugin, 'stable', ['stable'])?.channel).toBe('lts')
  })

  it('breaks a version tie by source trust', () => {
    const plugin = makePlugin({
      sources: [
        makeSource({ registryUrl: 'community', channel: 'stable', version: '1.0.0', trust: 'community' }),
        makeSource({ registryUrl: 'official', channel: 'stable', version: '1.0.0', trust: 'project' }),
      ],
    })
    expect(effectiveVariant(plugin, 'stable')?.registryUrl).toBe('official')
  })

  it('never filters a sideloaded .b3 by the ceiling or by a switched-off channel', () => {
    const plugin = makePlugin({
      sources: [
        makeSource({ registryUrl: 'official', channel: 'stable', version: '1.0.0' }),
        makeSource({ registryUrl: '/Users/me/demo.b3', channel: 'experiment', version: '2.0.0', local: true, trust: 'any' }),
      ],
    })
    expect(effectiveVariant(plugin, 'stable', ['experiment'])?.registryUrl).toBe('/Users/me/demo.b3')
  })

  it('still offers a sideloaded .b3 when it is the only source and its channel is off', () => {
    const plugin = makePlugin({
      sources: [makeSource({ registryUrl: '/Users/me/demo.b3', channel: 'testing', version: '0.1.0', local: true, trust: 'any' })],
    })
    expect(effectiveVariant(plugin, 'lts', ['testing'])?.version).toBe('0.1.0')
  })

  it('returns undefined for an orphan with no sources', () => {
    expect(effectiveVariant(makePlugin({ sources: [] }), 'experiment')).toBeUndefined()
  })
})

describe('availableVersion', () => {
  function dualChannel() {
    return makePlugin({
      version: '2.0.0',
      sources: [
        makeSource({ registryUrl: 's', channel: 'stable', version: '1.0.0' }),
        makeSource({ registryUrl: 's', channel: 'experiment', version: '2.0.0' }),
      ],
    })
  }

  it('is the stable version under a stable ceiling, even though a newer experiment build exists', () => {
    expect(availableVersion(dualChannel(), 'stable')).toBe('1.0.0')
  })

  it('is the experiment version under an experiment ceiling', () => {
    expect(availableVersion(dualChannel(), 'experiment')).toBe('2.0.0')
  })

  it('falls back to the plugin version when no variant is within the ceiling', () => {
    const experimentOnly = makePlugin({ version: '3.0.0', sources: [makeSource({ channel: 'experiment', version: '2.0.0' })] })
    expect(availableVersion(experimentOnly, 'stable')).toBe('3.0.0')
  })
})

describe('publishedChannels', () => {
  it('lists the distinct channels a plugin offers', () => {
    const plugin = makePlugin({
      sources: [
        makeSource({ registryUrl: 'a', channel: 'stable' }),
        makeSource({ registryUrl: 'b', channel: 'stable' }),
        makeSource({ registryUrl: 'c', channel: 'experiment' }),
      ],
    })
    expect(publishedChannels(plugin)).toEqual(['stable', 'experiment'])
  })
})

describe('isChannelVisible', () => {
  it('hides a build whose channel is switched off and shows one whose channel is on', () => {
    const experimentBuild = makeSource({ channel: 'experiment' })
    expect(isChannelVisible(experimentBuild, ['experiment'])).toBe(false)
    expect(isChannelVisible(experimentBuild, ['testing'])).toBe(true)
    expect(isChannelVisible(experimentBuild, [])).toBe(true)
  })

  it('never hides a sideloaded .b3, even on a switched-off channel', () => {
    const sideloaded = makeSource({ registryUrl: '/Users/me/demo.b3', channel: 'testing', local: true, trust: 'any' })
    expect(isChannelVisible(sideloaded, ['testing'])).toBe(true)
  })
})

describe('isListed and listedVariant: a plugin on switched-off channels only', () => {
  const experimentOnly = makePlugin({ sources: [makeSource({ channel: 'experiment', version: '2.0.0' })] })

  it('is not listed and has no listed variant', () => {
    expect(isListed(experimentOnly, ['experiment'])).toBe(false)
    expect(listedVariant(experimentOnly, 'experiment', ['experiment'])).toBeUndefined()
  })

  it('is not listed when every one of several builds is on a switched-off channel', () => {
    const plugin = makePlugin({ sources: [makeSource({ channel: 'testing', version: '1.0.0' }), makeSource({ channel: 'experiment', version: '2.0.0' })] })
    expect(isListed(plugin, ['testing', 'experiment'])).toBe(false)
    expect(listedVariant(plugin, 'experiment', ['testing', 'experiment'])).toBeUndefined()
  })

  it('is listed again once its channel is switched back on', () => {
    expect(isListed(experimentOnly, [])).toBe(true)
  })

  it('is not listed when it has no builds at all', () => {
    expect(isListed(makePlugin({ sources: [] }), [])).toBe(false)
  })
})

describe('isListed and listedVariant: one build on a switched-on channel', () => {
  const plugin = makePlugin({
    sources: [
      makeSource({ registryUrl: 'a', channel: 'stable', version: '1.0.0' }),
      makeSource({ registryUrl: 'b', channel: 'experiment', version: '2.0.0' }),
    ],
  })

  it('is listed and the listed variant is that build', () => {
    expect(isListed(plugin, ['experiment'])).toBe(true)
    expect(listedVariant(plugin, 'experiment', ['experiment'])).toMatchObject({ channel: 'stable', version: '1.0.0' })
  })

  it('is listed with the build above the ceiling when that is the only visible one', () => {
    expect(isListed(plugin, ['stable'])).toBe(true)
    expect(listedVariant(plugin, 'lts', ['stable'])).toMatchObject({ channel: 'experiment', version: '2.0.0' })
  })

  it('keeps a sideloaded .b3 listed when its channel is off', () => {
    const sideloaded = makePlugin({ sources: [makeSource({ registryUrl: '/Users/me/demo.b3', channel: 'testing', version: '0.1.0', local: true, trust: 'any' })] })
    expect(isListed(sideloaded, ['testing'])).toBe(true)
    expect(listedVariant(sideloaded, 'lts', ['testing'])?.version).toBe('0.1.0')
  })
})

describe('listedVariant: newest among visible sources', () => {
  const plugin = makePlugin({
    sources: [
      makeSource({ registryUrl: 'a', channel: 'testing', version: '3.0.0' }),
      makeSource({ registryUrl: 'b', channel: 'experiment', version: '4.0.0' }),
      makeSource({ registryUrl: 'c', channel: 'rc', version: '2.0.0' }),
    ],
  })

  it('picks the newest of the builds above the ceiling that stay visible', () => {
    expect(listedVariant(plugin, 'lts', [])?.version).toBe('4.0.0')
    expect(listedVariant(plugin, 'lts', ['experiment'])?.version).toBe('3.0.0')
    expect(listedVariant(plugin, 'lts', ['experiment', 'testing'])?.version).toBe('2.0.0')
  })

  it('prefers the build inside the ceiling over a newer one above it', () => {
    expect(listedVariant(plugin, 'rc', [])?.version).toBe('2.0.0')
  })

  it('breaks a version tie among visible builds by source trust', () => {
    const tied = makePlugin({
      sources: [
        makeSource({ registryUrl: 'community', channel: 'testing', version: '1.0.0', trust: 'community' }),
        makeSource({ registryUrl: 'official', channel: 'experiment', version: '1.0.0', trust: 'project' }),
      ],
    })
    expect(listedVariant(tied, 'lts', [])?.registryUrl).toBe('official')
  })
})
