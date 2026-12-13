// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PluginSource, ReleaseChannel } from '../../../../data/types'
import { compareSemanticVersions, sameVersion } from '@bespok3d/contract'
import { CHANNELS } from '../../../../data/catalog/bundled'
import { isInstalledVariant, sourceKey } from '../tabs/sources'

// What is on the printer, as the printer record names it.
export interface InstalledState {
  installedSource?: string
  installedChannel?: ReleaseChannel
  installedVersion?: string
}

// The channel the version rows are narrowed to, or every channel.
export type ChannelFilter = ReleaseChannel | 'all'

// What decides whether a row on a switched-off channel still shows.
export interface RowVisibility {
  disabledChannels: ReleaseChannel[]
  // The rows the user picked: the one the panel opened on and the one picked now.
  pickedKeys: (string | undefined)[]
  installed: InstalledState
}

const CHANNEL_ORDER: ReleaseChannel[] = CHANNELS.map((channel) => channel.id)

function channelRank(channel: ReleaseChannel): number {
  return CHANNEL_ORDER.indexOf(channel)
}

function newerFirst(left: PluginSource, right: PluginSource): number {
  const versionOrder = compareSemanticVersions(right.version, left.version)
  if (versionOrder !== 0) return versionOrder

  return channelRank(left.channel) - channelRank(right.channel)
}

// Newest version first; the same version on two channels lists the more stable one first.
export function sortNewestFirst(sources: PluginSource[]): PluginSource[] {
  return [...sources].sort(newerFirst)
}

// A row is the current install only when it is the variant the printer was installed from AND it still
// offers that exact version. A list that moved on offers another build, so the on-printer row carries
// the installed state instead.
export function isCurrentInstall(source: PluginSource, installed: InstalledState): boolean {
  if (!installed.installedVersion) return false

  return isInstalledVariant(source, installed.installedSource, installed.installedChannel)
    && sameVersion(source.version, installed.installedVersion)
}

// The version to show on a row: the numeric release without build metadata, so a dev-bundle atom reads
// `0.1.7`, not `0.1.7+dev.bb3a283c`. The channel is conveyed by the channel mark.
export function displayVersion(version: string): string {
  return version.split('+')[0]
}

// A row on a switched-off channel stays out of sight, unless it is a file on this machine (the user put
// it there on purpose), the row the user picked, or what the printer runs: hiding those would hide
// the user's own choice.
export function isHiddenRow(source: PluginSource, visibility: RowVisibility): boolean {
  if (source.local) return false
  if (!visibility.disabledChannels.includes(source.channel)) return false
  if (visibility.pickedKeys.includes(sourceKey(source))) return false

  return !isCurrentInstall(source, visibility.installed)
}

// The channels the rows offer, in channel order, for the filter chips.
export function offeredChannels(sources: PluginSource[]): ReleaseChannel[] {
  return CHANNEL_ORDER.filter((channel) => sources.some((source) => source.channel === channel))
}

// The channels a user can follow: every channel they have not switched off, plus the one this plugin
// follows even if it was switched off later, so the picker still shows what the plugin is set to.
export function followChoices(disabledChannels: ReleaseChannel[], following: ReleaseChannel): ReleaseChannel[] {
  return CHANNEL_ORDER.filter((channel) => channel === following || !disabledChannels.includes(channel))
}

// The printer runs a build no row offers any more (the list moved on, or the install predates the
// recorded source): that build gets its own read-only row so the user still sees what is installed.
export function showsOnPrinterRow(sources: PluginSource[], installed: InstalledState): boolean {
  if (!installed.installedVersion) return false

  return !sources.some((source) => isCurrentInstall(source, installed))
}
