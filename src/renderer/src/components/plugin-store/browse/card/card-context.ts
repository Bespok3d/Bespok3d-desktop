// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Plugin, PluginConfigField, PluginSource, ReleaseChannel } from '../../../../data/types'
import { listedVariant, type CeilingResolver } from '../../../../data/channels'
import { hasUpdate, installedFromRecords, updateVariant } from '../../../../data/channels/updates'
import type { InstalledOnPrinter } from '../../../../data/channels/updates'
import type { PluginVarsSave, ScopeChoice } from '../../../../data/plugin-vars'
import type { CardState } from './types'

// Everything a card needs that is not the plugin itself: the installed sets, the per-plugin channel
// ceiling, and the disabled channels. Threaded as one object so the grid wrappers do not each carry a
// growing prop list. cardProps derives the display version/channel + update flag from it.
export interface StoreCardContext {
  installedIds: string[]
  installedVersions: Record<string, string>
  installedSources: Record<string, string>
  // The build each installed copy came from, as the daemon names it; absent from an older daemon.
  installedFingerprints?: Record<string, string>
  installedChannels: Record<string, ReleaseChannel>
  deactivatedIds: string[]
  ceilingFor: CeilingResolver
  disabledChannels: ReleaseChannel[]
  selection?: CardSelection
  // What installing and updating from a card needs. Absent where no printer is managed.
  install?: CardInstallContext
  // Plugins whose updates install by themselves; read once for the whole store.
  autoUpdatedIds?: string[]
}

export interface CardInstallContext {
  printerId: string
  printActive: boolean
  blockedActions: string[]
  daemonVersion?: string
  catalogPlugins: Plugin[]
  savedVars: Record<string, string>
  onSaveVars?: (save: PluginVarsSave) => void
  scopeFor?: (field: PluginConfigField) => ScopeChoice
}

// The active multi-select pick (install OR uninstall mode): which cards can be picked, which are
// picked, and how to toggle one. Absent (undefined) when the store is in normal browse mode.
export interface CardSelection {
  selectedIds: string[]
  selectableIds: string[]
  onToggle: (pluginId: string) => void
}

export function cardSelectProps(plugin: Plugin, selection: CardSelection | undefined) {
  if (!selection) return { selecting: false }

  return {
    selecting: true,
    selectable: selection.selectableIds.includes(plugin.id),
    selected: selection.selectedIds.includes(plugin.id),
    onToggleSelect: () => selection.onToggle(plugin.id),
  }
}

// What the card says this plugin is at. An installed copy is read at its own source, so a card for a
// locally packed build shows that build and not the published one it is never going to be updated to.
export function cardVariant(plugin: Plugin, ctx: StoreCardContext, installed: InstalledOnPrinter): PluginSource | undefined {
  const winner = listedVariant(plugin, ctx.ceilingFor(plugin.id), ctx.disabledChannels)
  if (!installed.versions[plugin.id]) return winner

  return updateVariant(plugin, installed) ?? winner
}

export function cardInstalledOnPrinter(ctx: StoreCardContext): InstalledOnPrinter {
  return installedFromRecords(ctx.installedVersions, ctx.installedSources, ctx.ceilingFor, ctx.disabledChannels, ctx.installedFingerprints)
}

// An installed copy names the source it was recorded from; one whose source left the catalog names none,
// rather than a different listed source it never came from.
function installedSourceLabel(plugin: Plugin, ctx: StoreCardContext): string | undefined {
  const recordedUrl = ctx.installedSources[plugin.id]

  return plugin.sources.find((source) => source.registryUrl === recordedUrl)?.label
}

export function cardProps(plugin: Plugin, ctx: StoreCardContext): CardState & ReturnType<typeof cardSelectProps> {
  const installed = cardInstalledOnPrinter(ctx)
  const variant = cardVariant(plugin, ctx, installed)
  const displayVersion = variant?.version ?? plugin.version
  const displaySwVersion = variant?.swVersion ?? plugin.swVersion
  const isInstalled = ctx.installedIds.includes(plugin.id)

  return {
    plugin,
    installed: isInstalled,
    deactivated: ctx.deactivatedIds.includes(plugin.id),
    hasUpdate: hasUpdate(plugin, installed),
    displayVersion,
    displaySwVersion,
    installedVersion: ctx.installedVersions[plugin.id],
    displaySource: isInstalled ? installedSourceLabel(plugin, ctx) : variant?.label,
    displayTrust: variant?.trust ?? plugin.trust,
    displayChannel: variant?.channel ?? plugin.channel,
    installedChannel: ctx.installedChannels[plugin.id],
    ...cardSelectProps(plugin, ctx.selection),
  }
}
