// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Plugin, PluginSource, ReleaseChannel } from '../../../data/types'
import type { TFunction } from '../../../i18n'
import type { PortProblem } from '../../../data/ports'
import { compareSemanticVersions, daemonMeetsFloor, isNewerVersion, reportedVersionOrNull } from '@bespok3d/contract'
import { configAddressError } from '../../../data/address'
import { listedVariant } from '../../../data/channels'
import { isInstalledVariant } from './tabs/sources'
import type { InstalledState } from './versions/rows'
import { configComplete, missingRequiredFields } from '../config/config-form'
import { installBlockReason, type InstallBlock, type UnmetDaemonFloor } from './install-gate'

// An orphan is installed on the printer but offered by no catalog source (its sideloaded .b3 was
// removed while kept on the printer, with no bundled/online alternative): only uninstall remains.
export function isOrphan(plugin: Plugin): boolean {
  return plugin.sources.length === 0
}

// A .b3 file the user put on this machine (the Create tool's output takes the same path): unverified
// and local. It is the only kind of row the user can remove from the app.
export function isSideloadedSource(source: PluginSource): boolean {
  return source.local && source.trust === 'any'
}

// A plugin with such a file. Its docs are not build-bundled, so they are read from the local store at
// runtime.
export function isSideloaded(plugin: Plugin): boolean {
  return plugin.sources.some(isSideloadedSource)
}

// "Switch version" vs "Reinstall": selecting the exact variant already on the printer (same source +
// channel) is a reinstall, NOT a switch, even when the catalog source.version has drifted from the
// device version (the installed row shows the device version, so the button must agree with it). Any
// other source/channel is a switch; for an unrecorded-source install, fall back to a version compare.
export function isSwitchingVariant(installed: boolean, selected: PluginSource | undefined, installedSource?: string, installedChannel?: ReleaseChannel, installedVersion?: string): boolean {
  if (!installed || !selected) return false
  if (isInstalledVariant(selected, installedSource, installedChannel)) return false
  if (!installedSource) return !!installedVersion && selected.version !== installedVersion

  return true
}

// The exact variant on the printer: the recorded source AND channel when both are known, falling back
// to source-only (older records carry no channel) so the installed row is still preselected.
function installedVariantOf(plugin: Plugin, installedSource?: string, installedChannel?: ReleaseChannel): PluginSource | undefined {
  if (!installedSource) return undefined
  const exact = plugin.sources.find((source) => source.registryUrl === installedSource && source.channel === installedChannel)

  return exact ?? plugin.sources.find((source) => source.registryUrl === installedSource)
}

// An update, not a switch: the picked version is newer than what the printer runs AND on the channel the
// printer's install came from. Older records name no channel, so the installed row fills it in; the version
// is only ever the printer's own, since the list's version is the newest published, not what runs.
export function isSameChannelUpdate(plugin: Plugin, selected: PluginSource | undefined, installed: InstalledState): boolean {
  if (!selected) return false
  const currentVersion = installed.installedVersion
  const currentChannel = installed.installedChannel ?? installedVariantOf(plugin, installed.installedSource, installed.installedChannel)?.channel
  if (!currentVersion || selected.channel !== currentChannel) return false

  return isNewerVersion(selected.version, currentVersion)
}

// The Versions tab's initial selection: the installed variant, else what the channel ceiling installs,
// else the published (non-local) source, else the first listed.
export function defaultSelectedVariant(plugin: Plugin, ceiling: ReleaseChannel, disabledChannels: ReleaseChannel[], installedSource?: string, installedChannel?: ReleaseChannel): PluginSource | undefined {
  return installedVariantOf(plugin, installedSource, installedChannel)
    ?? listedVariant(plugin, ceiling, disabledChannels)
    ?? plugin.sources.find((source) => !source.local)
    ?? plugin.sources[0]
}

// The plugin as the version the user picked describes itself: its own About text, Doc and Changelog,
// and, for a version held on this machine, its own settings.
export function pluginAsPickedVersion(plugin: Plugin, picked: PluginSource | undefined): Plugin {
  if (!picked) return plugin

  return {
    ...plugin,
    // A package built without a description lists it as empty, which must not blank the About.
    description: picked.description || plugin.description,
    docUrl: picked.docUrl,
    changelogUrl: picked.changelogUrl,
    config: pickedVersionConfig(plugin, picked),
    declaresRoot: picked.declaresRoot,
  }
}

// The head names the installed version when one is on the printer, so its root chip is that version's
// own and never the flag of whichever version is picked in the Versions tab. An installed version the
// list no longer offers, or one the printer does not name, has no flag to read, which reads as a maybe.
// Only the same build matches: a build tag or a leading v may differ, a prerelease may not, so a listed
// 0.7.0-beta never stands in for an installed 0.7.0 nor a listed 0.7.0 for an installed 0.7.0-beta.
export function headRootFlag(plugin: Plugin, picked: Plugin, installed: { version?: string; source?: string } | null): boolean | undefined {
  if (!installed) return picked.declaresRoot
  const installedVersion = installed.version
  if (!installedVersion) return undefined
  const fromInstalledSource = plugin.sources.filter((source) => isFromInstalledSource(source, installed.source))
  const installedBuild = fromInstalledSource.find((source) => compareSemanticVersions(source.version, installedVersion) === 0)

  return installedBuild?.declaresRoot
}

function isFromInstalledSource(source: PluginSource, installedSource?: string): boolean {
  return !installedSource || source.registryUrl === installedSource
}

// A version held on this machine (a dropped .b3, a dev build) declares its settings in its own manifest,
// so those are the settings the form must show and send: an experimental build's extra settings are
// undrivable otherwise. A published version declares none of its own and keeps what its list says.
function pickedVersionConfig(plugin: Plugin, picked: PluginSource): Plugin['config'] {
  if (!picked.local || !picked.config) return plugin.config

  return picked.config
}

// Derives whether install is allowed and, when it is not, the single reason to show. Kept out of the
// component body so the panel reads as a flat list of derived values.
export function installGate(t: TFunction, plugin: Plugin, state: {
  multiVars: Record<string, string>; printerId?: string
  conflicts: string[]; portProblem: PortProblem | null; printActive: boolean; blockedActions: string[]
  daemonFloorUnmet?: UnmetDaemonFloor | null
}): { block: InstallBlock | null; canInstall: boolean } {
  const multiFields = plugin.config
  const configReady = multiFields ? configComplete(multiFields, state.multiVars) : true
  const missingFields = multiFields ? missingRequiredFields(multiFields, state.multiVars) : []
  const addressError = multiFields ? configAddressError(multiFields, state.multiVars) : null
  const canInstall = !!state.printerId && configReady && state.conflicts.length === 0
    && !state.portProblem && !addressError && !state.printActive && !state.daemonFloorUnmet
  const printBlock = installBlockReason(t, { ...state, configReady, missingFields, addressError })
  // A print only makes the install wait; when something else also refuses it, that is what to show.
  const otherBlock = state.printActive ? installBlockReason(t, { ...state, printActive: false, configReady, missingFields, addressError }) : null
  const block = otherBlock ?? printBlock

  return { block, canInstall }
}

// Which of the two answers the compatibility floor gives this plugin on this printer.
//
// A daemon version the printer actually reported, falling short of the floor the plugin declares, dims
// the Install button and says why: the install path refuses that pair anyway, and a button that can
// only fail is worse than no button. A floor with no version to check it against is a question the app
// could not ask rather than a bad pair, so that one warns and still lets the user go ahead. This is the
// same rule the install path applies, read from the same `daemonMeetsFloor`, so the card can never
// offer what the install would refuse.
export function daemonFloorVerdict(plugin: Plugin, daemonVersion?: string): { floorUnmet: UnmetDaemonFloor | null; versionUnknown: boolean } {
  const required = plugin.minDaemonVersion
  const running = reportedVersionOrNull(daemonVersion)
  if (!required) return { floorUnmet: null, versionUnknown: false }
  if (!running) return { floorUnmet: null, versionUnknown: true }

  return { floorUnmet: daemonMeetsFloor(running, required) ? null : { required, running }, versionUnknown: false }
}

// A plugin that released its notes with the version being offered has notes to show even when this app
// build carries no copy of them, which is every plugin released after the app the user is running.
export function hasReleaseNotes(plugin: Plugin): boolean {
  return !!plugin.changelog || !!plugin.changelogUrl
}

// Either half is worth a tab on its own: a plugin that ships no borrowed code still has a licence, and
// one whose list entry predates the licence link can still say who its code is owed to.
export function hasLicenceInfo(plugin: Plugin): boolean {
  return !!plugin.licenseUrl || !!plugin.attributions
}
