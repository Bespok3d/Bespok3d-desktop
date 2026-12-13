// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect } from 'react'
import type { NotificationPrefs } from '../../../../main/settings'
import type { Plugin, ReleaseChannel } from '../../data/types'
import type { CeilingResolver } from '../../data/channels'
import { useLocalStorageState } from '../common/hooks/useLocalStorageState'
import { newPluginNotices, withPluginIds } from './new-plugin-notices'
import { channelUpdateNotices, withSeenVersions } from './channel-update-notices'
import type { SeenChannelVersions } from './channel-update-notices'
import type { Notice } from './notices'

const NEW_PLUGINS_SEEN_KEY = 'b3d.newPluginsSeen'
const CHANNEL_VERSIONS_SEEN_KEY = 'b3d.channelVersionsSeen'

export interface CatalogNoticeInputs {
  plugins: Plugin[]
  // True once the catalog was read at least once; an empty first read must not seed an empty set.
  catalogReady: boolean
  installedVersions: Record<string, string>
  ceilingFor: CeilingResolver
  disabledChannels: ReleaseChannel[]
  prefs: NotificationPrefs
}

function sameRecord(left: SeenChannelVersions, right: SeenChannelVersions): boolean {
  const leftKeys = Object.keys(left)

  return leftKeys.length === Object.keys(right).length && leftKeys.every((key) => left[key] === right[key])
}

// The notices that come from the catalog itself: a plugin the store did not have before, and a newer
// version on the followed channel of a plugin the printer does not have. What was seen is kept in
// localStorage; the very first run records the whole catalog and shows nothing.
export function useCatalogNotices(inputs: CatalogNoticeInputs): Notice[] {
  const { plugins, catalogReady, installedVersions, ceilingFor, disabledChannels, prefs } = inputs
  const [seenPluginIds, setSeenPluginIds] = useLocalStorageState<string[] | null>(NEW_PLUGINS_SEEN_KEY, null)
  const [seenVersions, setSeenVersions] = useLocalStorageState<SeenChannelVersions | null>(CHANNEL_VERSIONS_SEEN_KEY, null)
  const ready = catalogReady && plugins.length > 0
  const channelInputs = { plugins, installedVersions, seenVersions: seenVersions ?? {}, ceilingFor, disabledChannels }

  function recordFirstSight() {
    if (!ready) return
    if (seenPluginIds === null) setSeenPluginIds(withPluginIds([], plugins))
    const recorded = withSeenVersions(channelInputs)
    if (seenVersions === null || !sameRecord(recorded, seenVersions)) setSeenVersions(recorded)
  }
  useEffect(recordFirstSight, [ready, plugins, installedVersions, ceilingFor, disabledChannels])
  if (!ready || seenPluginIds === null || seenVersions === null) return []
  const newPlugins = prefs.newPlugins ? newPluginNotices(plugins, seenPluginIds) : []
  const channelUpdates = prefs.channelUpdates ? channelUpdateNotices(channelInputs) : []

  return [...newPlugins, ...channelUpdates]
}
