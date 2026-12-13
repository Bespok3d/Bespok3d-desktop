// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PluginSource, ReleaseChannel } from '../../../../data/types'
import { useAsyncResource } from '../../../common/hooks/useAsyncResource'

// A variant's identity is registryUrl x channel, not registryUrl alone: one source can publish the
// same plugin id at several channels. The selection state keys on this composite.
export function sourceKey(source: PluginSource): string {
  return `${source.registryUrl}::${source.channel}`
}

// A row is the printer's install only when BOTH its registry and channel match what was recorded.
// registryUrl alone is wrong when one registry serves the same id on two channels (a stable atom and
// an experiment atom): the experiment row would otherwise borrow the stable install's version and
// pair a channel label with a version from a different atom. Older records carry no channel, so a
// missing installedChannel falls back to registry-only matching.
export function isInstalledVariant(source: PluginSource, installedSource?: string, installedChannel?: ReleaseChannel): boolean {
  if (source.registryUrl !== installedSource) return false

  return installedChannel === undefined || source.channel === installedChannel
}

interface AssetStat {
  downloadCount: number | null
  publishedAt: string | null
}

const EMPTY_STAT: AssetStat = { downloadCount: null, publishedAt: null }

// Real, fetched-from-GitHub stats for a source's release asset (download count + actual upload
// date). The manifest's published_at / publisher are placeholders, so the detail shows these.
export function useAssetInfo(downloadUrl?: string): AssetStat {
  function loadStat() {
    if (!downloadUrl || !/^https?:/.test(downloadUrl)) return Promise.resolve(EMPTY_STAT)

    return window.b3d.registry.assetInfo(downloadUrl)
  }

  return useAsyncResource(loadStat, [downloadUrl]).value ?? EMPTY_STAT
}
