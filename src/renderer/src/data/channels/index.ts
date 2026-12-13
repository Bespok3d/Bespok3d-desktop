// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Plugin, PluginSource, ReleaseChannel } from '../types'
import { isNewerVersion } from '@bespok3d/contract'

// Most-stable to least-stable. A user's chosen channel is a ceiling, not an exact pick: they accept
// builds at this rank or stabler, never riskier. So a plugin that only ships `stable` is still
// offered to someone whose ceiling is `experiment` (stable is stabler than experiment).
const STABILITY_RANK: Record<ReleaseChannel, number> = {
  lts: 0,
  stable: 1,
  rc: 2,
  testing: 3,
  experiment: 4,
}

// The ceiling used before the settings have loaded. Main's DEFAULT_PRIMARY_CHANNEL is the one a new
// install saves; default-channel-parity.test.ts fails if the two drift apart.
export const DEFAULT_PRIMARY_CHANNEL: ReleaseChannel = 'rc'

// Exported for the drift guard beside it (trust-rank-parity.test.ts): this table and the registry's
// own TRUST_RANK must order the tiers identically, or the store and the source picker would disagree
// about which list wins the same plugin.
export const SOURCE_TRUST_RANK: Record<PluginSource['trust'], number> = {
  manufacturer: 3,
  project: 2,
  community: 1,
  any: 0,
  unknown: -1,
  // Below unsigned: a signature that did not match is worse evidence than no signature at all, so when
  // two sources offer the same plugin the one whose signature failed never wins the pick.
  failed: -2,
}

export function allowsChannel(ceiling: ReleaseChannel, channel: ReleaseChannel): boolean {
  return STABILITY_RANK[channel] <= STABILITY_RANK[ceiling]
}

function sourceWins(candidate: PluginSource, current: PluginSource): boolean {
  if (isNewerVersion(candidate.version, current.version)) return true
  if (isNewerVersion(current.version, candidate.version)) return false

  return SOURCE_TRUST_RANK[candidate.trust] > SOURCE_TRUST_RANK[current.trust]
}

// A sideloaded .b3 (a source on this machine) is outside the channel rule: the user put that file
// there on purpose, so neither the ceiling nor a switched-off channel may hide it or refuse it.
export function isChannelEligible(source: PluginSource, ceiling: ReleaseChannel, disabledChannels: ReleaseChannel[]): boolean {
  if (source.local) return true

  return allowsChannel(ceiling, source.channel) && !disabledChannels.includes(source.channel)
}

// The single source (version + channel) the store would display and install for this plugin at the
// given ceiling: the newest variant at-or-stabler than the ceiling, with trust breaking a version
// tie. Returns undefined when the plugin publishes nothing within the ceiling, in which case the
// caller hides the card unless a channel filter facet explicitly surfaces it.
export function effectiveVariant(
  plugin: Plugin,
  ceiling: ReleaseChannel,
  disabledChannels: ReleaseChannel[] = [],
): PluginSource | undefined {
  const eligible = (plugin.sources ?? []).filter((source) => isChannelEligible(source, ceiling, disabledChannels))

  return eligible.reduce<PluginSource | undefined>(
    (best, source) => (!best || sourceWins(source, best) ? source : best),
    undefined,
  )
}

export function publishedChannels(plugin: Plugin): ReleaseChannel[] {
  return [...new Set(plugin.sources.map((source) => source.channel))]
}

// The version a user would actually get for this plugin at the given ceiling (the effective variant's
// version), falling back to the plugin's own when nothing is within the ceiling. Update detection
// compares THIS against the installed version, so an upgrade on a riskier channel than the user's pick
// is not mistaken for an available update.
export function availableVersion(plugin: Plugin, ceiling: ReleaseChannel, disabledChannels: ReleaseChannel[] = []): string {
  return effectiveVariant(plugin, ceiling, disabledChannels)?.version ?? plugin.version
}

// Resolves the stability ceiling for a plugin id (a global primary, optionally overridden per plugin).
export type CeilingResolver = (pluginId: string) => ReleaseChannel

// The permissive default: allow every channel (pick the absolute newest variant). Update surfaces that
// do not yet thread the user's real ceiling use this, matching the pre-channel winner behaviour.
export function ALLOW_ALL_CHANNELS(): ReleaseChannel {
  return 'experiment'
}
