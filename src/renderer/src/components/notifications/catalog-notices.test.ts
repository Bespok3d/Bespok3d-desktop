// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import type { Plugin } from '../../data/types'
import { channelUpdateNotices, withSeenVersions } from './channel-update-notices'
import type { ChannelUpdateInputs } from './channel-update-notices'
import { newPluginNotices, withPluginIds } from './new-plugin-notices'

function pluginAt(id: string, version: string): Plugin {
  return { id, title: id, tagline: `${id} tagline`, category: 'tuning', channel: 'stable', version, sources: [{ registryUrl: 'official', label: 'Official', version, channel: 'stable', trust: 'project', local: false }] } as Plugin
}

function inputs(overrides: Partial<ChannelUpdateInputs>): ChannelUpdateInputs {
  return { plugins: [], installedVersions: {}, seenVersions: {}, ceilingFor: () => 'rc', disabledChannels: [], ...overrides }
}

describe('channelUpdateNotices', () => {
  it('names a newer version than the one last seen', () => {
    const [notice] = channelUpdateNotices(inputs({ plugins: [pluginAt('demo', '1.1.0')], seenVersions: { 'demo:rc': '1.0.0' } }))

    expect(notice.id).toBe('channel-update:demo:rc:1.1.0')
    expect(notice.params).toEqual({ name: 'demo', version: '1.1.0', channel: 'rc' })
  })

  it('stays quiet for the same version, an unseen plugin and an installed plugin', () => {
    const plugins = [pluginAt('same', '1.0.0'), pluginAt('unseen', '2.0.0'), pluginAt('installed', '3.0.0')]
    const seenVersions = { 'same:rc': '1.0.0', 'installed:rc': '1.0.0' }

    expect(channelUpdateNotices(inputs({ plugins, seenVersions, installedVersions: { installed: '1.0.0' } }))).toEqual([])
  })
})

describe('withSeenVersions', () => {
  it('records a first sight and keeps an earlier record', () => {
    const recorded = withSeenVersions(inputs({ plugins: [pluginAt('old', '2.0.0'), pluginAt('fresh', '1.0.0')], seenVersions: { 'old:rc': '1.0.0' } }))

    expect(recorded).toEqual({ 'old:rc': '1.0.0', 'fresh:rc': '1.0.0' })
  })

  it('keeps an installed copy current', () => {
    expect(withSeenVersions(inputs({ plugins: [pluginAt('demo', '2.0.0')], installedVersions: { demo: '2.0.0' }, seenVersions: { 'demo:rc': '1.0.0' } }))).toEqual({ 'demo:rc': '2.0.0' })
  })
})

describe('newPluginNotices', () => {
  it('names only the plugins that are not in the seen set', () => {
    const notices = newPluginNotices([pluginAt('old', '1.0.0'), pluginAt('fresh', '1.0.0')], ['old'])

    expect(notices.map((notice) => notice.id)).toEqual(['new-plugin:fresh'])
    expect(notices[0].newPlugin).toMatchObject({ pluginId: 'fresh', tagline: 'fresh tagline', channel: 'stable' })
  })

  it('withPluginIds adds ids once', () => {
    expect(withPluginIds(['old'], [pluginAt('old', '1.0.0'), pluginAt('fresh', '1.0.0')])).toEqual(['old', 'fresh'])
  })
})
