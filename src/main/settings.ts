// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { randomBytes } from 'crypto'
import type { PackageBuild } from '@bespok3d/contract'
import { writeFileSync } from 'fs'
import { readJsonFile } from './json-store'
import { userDataPath } from './app-paths'
import type { UpdateFrequency } from './app-update/schedule'

export interface RepoCoords {
  owner: string
  repo: string
}

// Mirror of the renderer's ReleaseChannel (data/types.ts). Main never imports renderer code, so the
// five-member vocabulary is duplicated here the same way RegistryTrust mirrors TrustTier.
export type ReleaseChannel = 'lts' | 'stable' | 'rc' | 'testing' | 'experiment'

export interface AppSettings {
  pgpEnabled: boolean
  clientId: string
  // electron-updater source; unset = in-app auto-update disabled (the default until the app repo
  // exists). Set to enable updates from that repo's releases via the keychain GitHub token. (The
  // plugin catalog source is the Git Host "List repositories", not here.)
  appUpdateRepo?: RepoCoords
  // How often to poll for an app update (the Settings > Update pane). 'launch' checks once per run,
  // 'manual' never auto-checks.
  appUpdateFrequency: UpdateFrequency
  // Download an available update automatically (vs notify and wait for a manual download).
  appUpdateAutoDownload: boolean
  // Apply a downloaded update silently on the next quit (vs prompt to restart and apply now).
  appUpdateInstallOnQuit: boolean
  // The app version that ran last launch. When the running version differs, an update (or rollback)
  // landed, so the UI shows a one-time "you are now running X" confirmation.
  lastRunVersion?: string
  // The fingerprint of the build this app runs, so a rebuild published under the same version is
  // still offered as an update.
  installedBuild?: InstalledBuild
  // The fingerprint of a downloaded build, held until a restart actually runs it.
  pendingBuild?: PendingBuild
  // Which workbench layout the Create surface shows. A self-select A/B test for testers (A = section
  // tabs + coach rail, B = section rail + coach drawer). Removable once a direction is chosen.
  workbenchLayout: 'A' | 'B'
  // Plugin sources the user has switched off in the Repositories pane, keyed by registry url. A
  // disabled source is left out of the catalog fetch but still listed (as off) so it can be undone.
  disabledSources?: string[]
  // The global default release channel: a stability CEILING, not an exact pick. The store offers the
  // newest variant of each plugin at-or-stabler than this (data/channels.ts effectiveVariant). A
  // per-plugin override (renderer localStorage) can raise or lower it for one plugin.
  primaryReleaseChannel?: ReleaseChannel
  // Channels the user explicitly opted out of, excluded even when at-or-stabler than the ceiling.
  disabledChannels?: ReleaseChannel[]
  // Display preferences persisted across launches (previously renderer-only state lost on reload).
  // theme is the user's pick; the renderer resolves 'system' against the OS at runtime.
  theme?: 'light' | 'dark' | 'system'
  density?: 'compact' | 'comfortable' | 'spacious'
  // Whether the plugin store groups cards by category. uiLocale unset = follow the OS locale.
  storeGrouped?: boolean
  uiLocale?: string
  // When the plugin list was last refreshed against the plugins' own repos, and when a refresh was
  // last offered before an install. Unset means never. Both are epoch ms, and both are needed: the
  // first is the age the offer states, the second holds the offer to once an hour even when the
  // answer was to proceed with the list as it stands.
  listingRefreshedAt?: number
  listingRefreshProposedAt?: number
  // What the published lists last offered for the printer's own machinery, by package name: the
  // daemon, and each adapter's jinni. Both are released as their own signed packages so a fix reaches
  // printers without waiting for an app release, and every reader of "which version would this app
  // install" is synchronous, so the numbers the last list pass learned are written down here rather
  // than asked for again. A package missing here was never offered, and the copy this build ships is
  // then the answer for it.
  offeredSystemVersions?: Record<string, string>
  // The fingerprint each of those offers carried, kept with the version it came with so a fingerprint
  // never outlives its offer. It tells a same-version rebuild from the copy this build ships, and it is
  // written down for the same reason as the version: a restart must not forget which build was offered.
  offeredSystemFingerprints?: Record<string, PackageBuild>
  // Usage reporting: the answer, and nothing else. Unset means the user has never been asked, so
  // nothing is sent and nothing is kept to send later if they say yes. No value that could tell this
  // install from another one is stored here or anywhere else, which is why saying yes creates nothing
  // and saying no has nothing to destroy.
  analyticsConsent?: 'granted' | 'refused'
  // Where the git host sign-in is kept. Unset or 'keychain': the system keychain of this Bespok3d
  // version alone. 'shared-file': one encrypted file every Bespok3d version on this computer reads.
  secretStorage?: 'keychain' | 'shared-file'
  // Whether the user has been through the first-run channels explanation. Unset means not yet.
  channelsIntroSeen?: boolean
  // Which events raise a notification. Each one can be switched off on its own.
  notifications?: NotificationPrefs
  // Plugin ids whose updates on their own channel install without asking.
  autoUpdatePlugins?: string[]
  // Every plugin id the lists offered when the user last looked, so a plugin new since then can be
  // named. Unset means the list was never taken, which is different from an empty list.
  knownPluginIds?: string[]
}

export interface NotificationPrefs {
  channelUpdates: boolean
  newPlugins: boolean
  updateAvailable: boolean
  autoUpdateDone: boolean
}

// executableStamp is the modification time of the executable that ran the build when it was recorded.
// A build put in place outside the updater changes that file, so a record whose stamp no longer
// matches describes a build that has left. Records saved before the stamp existed carry none.
export interface InstalledBuild {
  version: string
  digest: string
  executableStamp?: number
}

// executableStamp is the modification time of the executable that downloaded the build: installing
// the build replaces that file, so a changed stamp tells the build now runs.
export interface PendingBuild extends InstalledBuild {
  executableStamp: number
}

// A new install follows every channel up to RC: LTS, Stable and RC are on, Testing and Experiment
// wait until the user turns them on.
export const DEFAULT_PRIMARY_CHANNEL: ReleaseChannel = 'rc'

const DEFAULTS: AppSettings = {
  pgpEnabled: false,
  clientId: '',
  appUpdateFrequency: 'daily',
  appUpdateAutoDownload: false,
  appUpdateInstallOnQuit: true,
  workbenchLayout: 'A',
  primaryReleaseChannel: DEFAULT_PRIMARY_CHANNEL,
  notifications: { channelUpdates: true, newPlugins: true, updateAvailable: true, autoUpdateDone: true },
  theme: 'system',
  density: 'comfortable',
  storeGrouped: false,
}

function settingsPath(): string {
  return userDataPath('settings.json')
}

// An unattended run has nobody to answer the first-run channels question, and the window that asks
// it would stand in front of everything the run drives. It is never asked, as with usage reporting.
// The default is only read, never saved, so a profile reused by a person still asks them.
function unattendedRunDefaults(): Partial<AppSettings> {
  return process.env.B3D_AUTOMATED_RUN ? { channelsIntroSeen: true } : {}
}

const CHANNELS_STABLEST_FIRST: ReleaseChannel[] = ['lts', 'stable', 'rc', 'testing', 'experiment']
const OFF_UNTIL_CHOSEN: ReleaseChannel[] = ['testing', 'experiment']

// Testing and Experiment builds are for people who chose them, so a new install starts with them off.
// An install from before the switches existed may already follow one of them as its default channel:
// it keeps every channel up to that default on, so the upgrade hides none of its builds.
function defaultDisabledChannels(primaryChannel: ReleaseChannel): ReleaseChannel[] {
  const riskierThanPrimary = CHANNELS_STABLEST_FIRST.slice(CHANNELS_STABLEST_FIRST.indexOf(primaryChannel) + 1)

  return OFF_UNTIL_CHOSEN.filter((channel) => riskierThanPrimary.includes(channel))
}

function storedSettings(): AppSettings {
  const stored = readJsonFile<Partial<AppSettings>>(settingsPath(), {})
  const primaryChannel = stored.primaryReleaseChannel ?? DEFAULT_PRIMARY_CHANNEL

  return { ...DEFAULTS, disabledChannels: defaultDisabledChannels(primaryChannel), ...stored }
}

export function loadSettings(): AppSettings {
  return { ...unattendedRunDefaults(), ...storedSettings() }
}

export function saveSettings(patch: Partial<AppSettings>): AppSettings {
  writeFileSync(settingsPath(), JSON.stringify({ ...storedSettings(), ...patch }, null, 2))

  return loadSettings()
}

// Switch a plugin source on or off by registry url. Off adds it to disabledSources; on removes it.
export function setSourceEnabled(url: string, enabled: boolean): AppSettings {
  const without = (loadSettings().disabledSources ?? []).filter((entry) => entry !== url)

  return saveSettings({ disabledSources: enabled ? without : [...without, url] })
}

// Switch a release channel on or off. Off adds it to disabledChannels (excluded even when within the
// ceiling); on removes it. The primary channel itself is a plain scalar set via the generic settings:set.
export function setChannelEnabled(channel: ReleaseChannel, enabled: boolean): AppSettings {
  const without = (loadSettings().disabledChannels ?? []).filter((entry) => entry !== channel)

  return saveSettings({ disabledChannels: enabled ? without : [...without, channel] })
}

// A stable identity for this computer when PGP is off, generated once and persisted. Lets a printer
// ACL name and revoke this client without a GPG key.
export function clientId(): string {
  const current = loadSettings().clientId
  if (current) return current
  const generated = `client-${randomBytes(8).toString('hex')}`
  saveSettings({ clientId: generated })

  return generated
}
