// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The Collection concept (its domain type, wire entry, member type, and resolution helpers) lives in
// one cohesive module, data/collections.ts; CatalogPayload below carries the wire entries.
import type { CollectionEntry } from './collections'
import type { PluginConfigField, IndexConfigField, IndexVariable } from './plugin-config'
import type { NeedsNewerApp, RegistryTrust, SourceFailure, SourceFailureReason } from '../../../main/registry/model'

// The renderer's name for the trust a SOURCE was granted. It is an alias, not a copy: the list of
// tiers is declared once, where the registry decides them (main/registry/model.ts), so a tier added
// there cannot go missing here. The renderer receives the tier as a plain string over IPC, which is
// exactly why nothing would fail on a divergence if the two lists were written out twice.
export type TrustTier = RegistryTrust
export type ReleaseChannel = 'lts' | 'stable' | 'rc' | 'testing' | 'experiment'

// The printer identity, its connection-ladder reading, and the enrollment log live in one cohesive
// module, data/printer.ts (same split-by-concern pattern as collections.ts and plugin-config.ts);
// re-exported here so importers keep a single data/types entry point.
export type { Printer, ConnectionReach, PrinterConnection } from './printer'
export type { PrinterProblem } from '@bespok3d/contract'

export interface PluginMacro {
  name: string
  description: string
  params?: string
}

export type { PluginConfigField, IndexConfigField } from './plugin-config'
export type { LocalPackageInfo, AddLocalResult } from './local-package'

export interface PluginEndpoint {
  label: string
  path: string
}

// One source that offers a plugin (the detail-view source picker iterates these). `label` is the
// source's human name (e.g. "Bespok3d Official" or "bundled offline copy"); `installed` marks the
// source the printer's current copy came from, when known.
export interface PluginSource {
  registryUrl: string
  label: string
  version: string
  // The build fingerprint of this variant's package (a sha256 of the builder version plus the
  // contents), when the list names one. Any difference from the installed one is offered as an update.
  fingerprint?: string
  // The packaged upstream version this variant ships, when it wraps an external project (e.g. Fluidd
  // 1.37.2). Absent for a plugin that wraps nothing. Shown as the primary version, plugin version in
  // brackets.
  swVersion?: string
  // The release channel this specific variant publishes. One plugin id can appear on the same
  // source at several channels, so a variant's identity is registryUrl x channel, not registryUrl
  // alone. Drives the ceiling-based pick (data/channels.ts) and the Versions-tab channel selector.
  channel: ReleaseChannel
  trust: TrustTier
  local: boolean
  publishedAt?: string
  downloadUrl?: string
  installed?: boolean
  // The settings THIS version declares. A published list states them for the whole plugin, but a
  // package held on this machine states them in its own manifest, and an experimental build that
  // carries extra settings is unusable unless the panel shows the picked version's own list.
  config?: PluginConfigField[]
  // The change of shape THIS version declares. A plugin listed by several sources shows one catalog
  // row, and the version that changes what the plugin does is not always the one that row came from,
  // so the terms have to travel with the version they were written for.
  migration?: MigrationTerms
  // The About text and the doc and release-notes addresses THIS version publishes. The catalog row
  // describes the most trusted version, so a newer build from a less trusted source would otherwise
  // show an older version's About, Doc and Changelog. An address left empty means the copy bundled
  // with the app.
  description?: string
  docUrl?: string
  changelogUrl?: string
  // Whether a service of THIS version runs as root. One version can declare root while another does
  // not, so the store names the picked version's, never the catalog row's.
  declaresRoot?: boolean
}

// Marks a plugin whose running service writes a log we can tail and surface in the Captured tab.
// Both fields optional: a managed-service plugin gets an empty `{}` (default to the wrapper log,
// capture URLs); `path` overrides the source, `captures` adds named regex patterns beyond URLs.
export interface PluginLog {
  path?: string
  captures?: Record<string, string>
}

// What a package declares when its next version is not just a newer build but a change to the shape of
// what sits on the printer. Without it the app cannot tell the two apart and sends an ordinary update;
// with it, the publisher says from which installed version onwards it applies, what the user is told is
// happening, and which daemon has to be on the printer first. A plugin that retires into a collection
// and a plugin that keeps its id and changes what it does both declare it the same way.
export interface MigrationTerms {
  fromVersion?: string
  // The version the new shape arrives in. A printer already carrying it (or anything after it) has
  // made the move, so its next ordinary update is an ordinary update again.
  untilVersion?: string
  summary: string
  requiresDaemon?: string
}

// The wire form of the same declaration (snake_case, like every other index field).
export interface MigrationEntry {
  from_version?: string
  until_version?: string
  summary: string
  requires_daemon?: string
}

export interface Plugin {
  id: string
  name: string
  title: string
  category: string
  tagline: string
  description: string
  version: string
  // The packaged upstream version, when this plugin wraps an external project. Shown as the primary
  // version with the plugin version in brackets; absent for a plugin that wraps nothing.
  swVersion?: string
  channel: ReleaseChannel
  publisher: string
  // The human/org display name that authored this plugin. Distinct from `publisher` (the signing-key
  // fingerprint that PROVES it): the author and the key that signs may differ, and only the signature
  // is proof.
  author?: string
  // Who a signature PROVED published the list this came from; null when nobody did, and the store then
  // shows nothing rather than repeating the unchecked claim `publisher` above makes.
  signer: string | null
  trust: TrustTier
  deps: string[]
  conflicts: string[]
  printerSpecific?: boolean
  // The printer's own machinery (the daemon, an adapter's jinni) rather than something a user added.
  // The store offers it an update and never a removal: peeling it off strands an enrolled printer.
  systemPackage?: boolean
  // A service of the shown version runs as root on the printer, so the store names that before install.
  declaresRoot?: boolean
  endpoints?: PluginEndpoint[]
  config?: PluginConfigField[]
  minDaemonVersion?: string
  // The publisher saying this version changes the shape of what is on the printer, so the app offers it
  // as a move it walks the user through rather than as one more update badge.
  migration?: MigrationTerms
  publishedAt?: string
  updatedAt?: string
  homepage?: string
  doc?: string
  changelog?: string
  // Where the README and the release notes of the offered version can be read at runtime. Present only
  // when the publisher released them with that version; the bundled copy above is what shows without it.
  docUrl?: string
  changelogUrl?: string
  // Where the plugin's licence can be read, and who its code is owed to. Both come straight from the
  // list entry, so the Licence tab never has to open the package to show them.
  licenseUrl?: string
  attributions?: string
  macros?: PluginMacro[]
  log?: PluginLog
  // True when this entry came from the local bundled dev index rather than a published list. Only
  // happens in dev builds; the UI badges it so a developer can tell local plugins from listed ones.
  local?: boolean
  // Every source offering this plugin (winner first). length > 1 means the same plugin is on more
  // than one source (e.g. local dev + published); the detail view lets the user pick which to use.
  sources: PluginSource[]
}


// Wire shape of one plugin in the federated index (snake_case on disk, ADR-0012), enriched by
// the main-process resolver with the source registry's `trust` and `registry_url`. The loader
// maps this to the camelCase `Plugin` at exactly one boundary (data/catalog.ts).
export interface IndexEntry {
  name: string
  title: string
  version: string
  // The build fingerprint of the package (a sha256 of the builder version plus the contents), when
  // the list names one (absent on older lists).
  fingerprint?: string
  sw_version?: string
  description: string
  tagline: string
  category: string
  channel: ReleaseChannel
  publisher: string
  author?: string
  printer_specific: boolean
  published_at: string
  updated_at: string
  // `variables` are the values the printer refuses to install without (absent on lists built before
  // the entry carried them).
  requires: { capabilities: string[]; variables?: IndexVariable[] }
  provides: string[]
  deps: string[]
  conflicts: string[]
  doc_url: string
  download_url: string
  trust: TrustTier
  // Absent on a published list: the resolver stamps it after checking the signature over the bytes.
  signer?: string | null
  registry_url: string
  // Configured root that led to a nested list. The actual registry_url still identifies the package.
  source_url?: string
  // Directly from the configured source shown in Settings > Repositories, including nested lists.
  source_name?: string
  endpoints?: PluginEndpoint[]
  changelog_url?: string
  license_url?: string
  attributions?: string
  icon?: string
  min_daemon_version?: string
  migration?: MigrationEntry
  // True for the daemon and for an adapter's jinni. Stamped by main from what this build carries
  // (never read from a published list), because only main knows both package names.
  system_package?: boolean
  // The builder's reading of the package's services: true when one runs as root (a service with no
  // `runas` runs as root). Absent on lists built before the builder stamped it.
  declares_root?: boolean
  homepage?: string
  macros?: PluginMacro[]
  config?: IndexConfigField[]
  log?: PluginLog
  // Every source offering this plugin name, winner first; set only on the winner entry by the
  // resolver. The renderer maps these to Plugin.sources.
  variants?: IndexEntry[]
}

export interface RegistrySummary {
  url: string
  name: string
  trust: TrustTier
  pluginCount: number
  enabled: boolean
  locked: boolean
}

export type SourceStatus = 'ok' | 'failed' | 'disabled'
// Why a source failed to load, so the pane can show an actionable hint (e.g. sign in) rather than a
// raw error. Declared once in the main process; null on a row when the source is ok or disabled.
export type { SourceFailureReason }

// One row in the Repositories pane: a configured plugin source with its real state. `label` is the
// human-readable id (a github coordinate or "bundled"), `name` the catalog title.
export interface SourceRow {
  url: string
  label: string
  name: string
  trust: TrustTier
  locked: boolean
  enabled: boolean
  status: SourceStatus
  pluginCount: number
  error: string | null
  reason: SourceFailureReason | null
}

export interface CatalogPayload {
  name: string
  publisher: string
  updated: string
  trust: TrustTier
  plugins: IndexEntry[]
  // Collections (kind:collection) ride the same wire as plugins but in a separate array; the loader
  // maps them to the camelCase `Collection` type. A collection entry's wire shape carries `members`.
  collections: CollectionEntry[]
  registries: RegistrySummary[]
  sources: SourceRow[]
  drops: string[]
  // Every list that failed to load, root or sub-list, with the plugins its last good copy listed.
  failures: SourceFailure[]
  // Items the lists offer that need a newer Bespok3d than this one; they are not shown.
  needsNewerApp: NeedsNewerApp[]
}

export interface Category {
  id: string
  title: string
  sub: string
  icon: string
}

export interface Repository {
  id: string
  name: string
  url: string
  trust: TrustTier
  enabled: boolean
  locked: boolean
  lastSync: string
  pluginCount: number
  note: string
}

export interface Channel {
  id: ReleaseChannel
  label: string
  short: string
  description: string
  cadence: string
  tone: string
  defaultOn: boolean
}
