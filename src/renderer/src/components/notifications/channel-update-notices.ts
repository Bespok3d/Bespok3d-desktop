// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { isNewerVersion } from '@bespok3d/contract'
import type { Plugin, ReleaseChannel } from '../../data/types'
import { availableVersion } from '../../data/channels'
import type { CeilingResolver } from '../../data/channels'
import type { Notice } from './notices'

// The last version seen for each plugin on the channel the user follows, keyed `<plugin id>:<channel>`.
export type SeenChannelVersions = Record<string, string>

export interface ChannelUpdateInputs {
  plugins: Plugin[]
  installedVersions: Record<string, string>
  seenVersions: SeenChannelVersions
  ceilingFor: CeilingResolver
  disabledChannels: ReleaseChannel[]
}

function seenKey(pluginId: string, channel: ReleaseChannel): string {
  return `${pluginId}:${channel}`
}

function followedVersion(plugin: Plugin, inputs: ChannelUpdateInputs): string {
  return availableVersion(plugin, inputs.ceilingFor(plugin.id), inputs.disabledChannels)
}

function channelUpdateNotice(plugin: Plugin, channel: ReleaseChannel, version: string): Notice {
  return {
    id: `channel-update:${plugin.id}:${channel}:${version}`,
    severity: 'info',
    titleKey: 'notif.channel_update.title',
    bodyKey: 'notif.channel_update.body',
    params: { name: plugin.title, version, channel },
    action: { kind: 'open-plugin', pluginId: plugin.id, labelKey: 'notif.channel_update.action' },
  }
}

// A plugin that is not on the printer, whose followed channel now carries a newer version than the one
// last seen. An installed plugin is the update notice's business, never this one's.
export function channelUpdateNotices(inputs: ChannelUpdateInputs): Notice[] {
  return inputs.plugins.flatMap((plugin) => {
    if (plugin.id in inputs.installedVersions) return []
    const channel = inputs.ceilingFor(plugin.id)
    const lastSeen = inputs.seenVersions[seenKey(plugin.id, channel)]
    const version = followedVersion(plugin, inputs)

    return lastSeen !== undefined && isNewerVersion(version, lastSeen) ? [channelUpdateNotice(plugin, channel, version)] : []
  })
}

// First sight of a plugin on its channel records its version without a notice. An installed copy keeps
// its record current, so removing it later never announces what it already had.
export function withSeenVersions(inputs: ChannelUpdateInputs): SeenChannelVersions {
  const additions = inputs.plugins
    .filter((plugin) => plugin.id in inputs.installedVersions || inputs.seenVersions[seenKey(plugin.id, inputs.ceilingFor(plugin.id))] === undefined)
    .map((plugin) => [seenKey(plugin.id, inputs.ceilingFor(plugin.id)), followedVersion(plugin, inputs)] as const)

  return { ...inputs.seenVersions, ...Object.fromEntries(additions) }
}
