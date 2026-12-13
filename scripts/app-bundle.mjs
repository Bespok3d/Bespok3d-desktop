// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The app's offline-bundle build glue (relay packet 4, the relocation). Owns everything app-flavored
// that b3-builder must never contain: which plugins this app bundles (bundle.json / bundle.dev.json),
// dev/release curation, dev-only channel variants, the `-dev.N` build number (dev-build-number.mjs),
// every not-yet-released plugin in the dev bundle (dev-unreleased.mjs), the combined "Bespok3d
// Official" catalog, and doc-staging beside the served index. b3-builder is called as an ordinary
// library (its packIfChanged + builderVersion, imported from its built dist/core) for the one thing it
// owns: turning a plugin dir into a `.b3`. REPLACES scripts/generate-index.mjs.
//
// buildIndex / variantSources are pure (or fs-injected) so they can be unit-tested
// without a real build; they carry the SAME signatures generate-index.mjs had, so the app's test
// importers re-point by path only. buildBundle is the new full orchestration pack-plugins.sh delegates
// to: discover the bundled + variant set, pack each via b3-builder (skip-if-unchanged on), assemble the
// index, stage docs, write index.json.
//
// The catalog-shape helpers below (providerByService, resolveStoreDeps, atomKey, latestUpdated,
// isCollection, assertUniqueAtoms, copyIfPresent) are deliberately self-contained rather than imported
// from b3-builder's core, for two reasons. First, requiredServices here is tolerant of BOTH the
// service-model `require` form and the legacy flat `depends` form (the app's own test fixtures still
// exercise the legacy form); the core's requiredServiceNames supports only `require`, so reusing it
// would silently break dep resolution for a legacy-shaped manifest. Second, only buildBundle's real
// packing step needs b3-builder, so ONLY it imports the @bespok3d/builder package, and lazily (dynamic
// `import()` inside the function body), so loading this module for its pure functions never touches
// b3-builder at all.
//
// Because the pure path does not import the builder core, the catalog-base primitives here (the shared
// entry fields, atomKey, latestUpdated, isCollection) are a deliberate mirror of b3-builder's canonical
// copies. Per the single-source-of-truth rule for an unavoidable mirror, a cross-boundary drift test
// (scripts/test/app-bundle.test.mjs) asserts this entry agrees with the core's sharedEntryFields on
// every field the two flavors share; the app entry adds resolved deps + a disk-relative doc_url +
// download_url on top, which are the caller-specific flavor and deliberately not shared.

import { basename, dirname, resolve } from 'node:path'
import { declaredRunasClasses, rootRunsPluginFiles } from '@bespok3d/contract'
import { SIGNING_KEY_VAR, listPublisher, signPackages, stampPublisher, writeSignedIndex } from './bundle-signing.mjs'
import { stampDevVersions } from './dev-build-number.mjs'
import { assertDocVideosWithinCap } from './doc-video-cap.mjs'
import { isUnreleased, readLiveVersions } from './dev-unreleased.mjs'

const REGISTRY_NAME = 'Bespok3d Official'
export const REGISTRY_PUBLISHER = 'PLACEHOLDER'
const INDEX_SCHEMA_VERSION = 1
const BASE_DEPENDENCY = 'base'
// Services the DAEMON serves, never a plugin. A manifest that requires one of these is asking for a
// new-enough daemon build, not for another plugin to be installed, so it must never resolve to a
// store dep: no plugin has that id and the install would chase a package that does not exist.
// Mirrors daemon/core/packages/daemon_services.py, pinned to it by build-index.test.ts.
export const DAEMON_SERVED_SERVICES = new Set(['migrate-patch'])

// Plugin sources live in the sibling `plugins/` tree (the repo split: each plugin/co-repo is its own
// dir, e.g. plugins/u1-hw-camera/plugin or plugins/u1-klipper-config-enhancers/cpu-temp). Discovery
// scans that tree for manifests. A plugin's identity is its manifest .name, not its directory name,
// so the layout (a solo repo's `plugin/` vs a co-repo's `<id>/`) does not matter.
const DISCOVERY_MAX_DEPTH = 4
const PACKED_VERSIONS_FILE = 'packed-versions.tsv'
const SKIP_DIRS = new Set(['dist', 'node_modules', '.git', '.github', 'files', 'doc', 'scripts'])

function dependencyName(dependency) {
  return dependency.split('@')[0]
}

// Tolerant of both the service-model form (`provides: [{service}]`, `require: [{service}]`)
// and the legacy flat form (`provides: ["x"]`, `depends: ["x@>=1.0"]`) during the migration.
function serviceName(provided) {
  return typeof provided === 'string' ? provided : provided.service
}

function requiredServices(manifest) {
  const declared =
    manifest.require !== undefined
      ? manifest.require.map((requirement) => requirement.service)
      : (manifest.depends ?? []).map(dependencyName).filter((service) => service !== BASE_DEPENDENCY)

  return declared.filter((service) => !DAEMON_SERVED_SERVICES.has(service))
}

function providerByService(manifests) {
  const providers = {}
  manifests.forEach((manifest) => {
    ;(manifest.provides ?? []).forEach((provided) => {
      const service = serviceName(provided)
      if (!(service in providers)) providers[service] = manifest.name
    })
  })
  return providers
}

// The catalog "deps" are store plugin ids. They are derived from the service graph:
// a manifest that requires a service resolves to whichever plugin provides it. The
// base layer is not a store plugin, so it is dropped.
function resolveStoreDeps(manifest, providers) {
  const resolved = []
  requiredServices(manifest).forEach((service) => {
    const providerId = providers[service] ?? service
    if (!resolved.includes(providerId)) resolved.push(providerId)
  })
  return resolved
}

function copyIfPresent(target, source, keys) {
  keys.forEach((key) => {
    if (source[key] !== undefined) target[key] = source[key]
  })
}

// A client must render the store card and the full detail page from the index ALONE,
// without downloading the .b3 (saves bandwidth on capped connections and avoids inflating
// the package download count for plugins the user only browses). So every display field is
// either inline here or referenced as a URL to web-renderable markdown plus its media. The
// .b3 is install payload only. doc_url/changelog_url are disk-relative for the bundled list
// and absolute URLs when published; media inside resolves relative to the doc file.
// The capture tab tails a plugin's log. An explicit manifest `log` block (path / named captures)
// wins; otherwise a managed-service plugin gets an empty marker so the renderer shows the tab and
// the daemon defaults to the service's wrapper log. No service and no block => no log, no tab.
function logSource(manifest) {
  if (manifest.log) return manifest.log
  const services = manifest.install?.service ?? []
  return services.length > 0 ? {} : undefined
}

// One id can carry several channel atoms in the same index (a stable atom beside a dev-bundled
// experiment variant), so anything held per-atom keys on name@version, never on name alone: a
// name-keyed map would silently apply one atom's value to its same-id sibling.
function atomKey(manifest) {
  return `${manifest.name}@${manifest.version}`
}

// A collection (kind:collection) is install-orchestration metadata, never an installable artifact:
// it lists member plugin ids + version constraints and ships no files/, no install block, no .b3. It
// is emitted into a separate collections[] so it never reaches .b3 resolution downstream.
function isCollection(manifest) {
  return manifest.kind === 'collection'
}

function buildCollectionEntry(manifest) {
  const entry = {
    name: manifest.name,
    title: manifest.title,
    version: manifest.version,
    description: manifest.description,
    tagline: manifest.tagline,
    category: manifest.category,
    channel: manifest.channel,
    publisher: manifest.publisher,
    printer_specific: manifest.printer_specific ?? false,
    published_at: manifest.published_at,
    updated_at: manifest.updated_at,
    members: manifest.members ?? [],
    doc_url: `${manifest.name}/doc/README.md`,
  }
  // `migration` is the publisher saying an installed plugin of this id is retiring into the set: the
  // versions the takeover was written for and the sentence the user reads before it runs. Dropped here,
  // an offline install has no way to tell the user their plugin is about to be taken off.
  copyIfPresent(entry, manifest, ['icon', 'min_app_version', 'homepage', 'author', 'attributions', 'migration'])
  applyLicenseUrl(entry, manifest)
  if (manifest.changelog) entry.changelog_url = `${manifest.name}/${manifest.changelog}`
  return entry
}

// Unlike the changelog, a licence file is never staged next to the index and never a release asset: it
// lives in the plugin's own repo and the store only links out to it. So the manifest carries the whole
// link and the entry passes it through, rather than a disk-relative path.
function applyLicenseUrl(entry, manifest) {
  if (manifest.license) entry.license_url = manifest.license
}

function latestUpdated(entries) {
  return entries.reduce((latest, entry) => (entry.updated_at > latest ? entry.updated_at : latest), '')
}

// The fingerprint is the one the build wrote into the packed manifest, read back by filename and never
// recomputed here: the app compares a catalog entry against the manifest on a printer, so the two must
// be one value. A pure buildIndex call packs nothing, and its entries then carry none.
function applyPackageFingerprint(entry, packageFingerprints) {
  const fingerprint = packageFingerprints[entry.download_url]
  if (fingerprint) entry.fingerprint = fingerprint
}

// An adapter (kind:adapter) packs and signs like any plugin but is never installed from the store: it
// lands in its own adapters[] section, the copy the app falls back to with no network at all. A mirror
// of b3-builder's buildAdapterAtom minus `kind`, pinned to it by app-bundle.test.mjs. The version never
// takes a dev build tag, because the app refuses a copy whose packed manifest names another version.
function isAdapter(manifest) {
  return manifest.kind === 'adapter'
}

function buildAdapterEntry(manifest, packageFingerprints) {
  const entry = {
    name: manifest.name,
    title: manifest.title,
    version: manifest.version,
    description: manifest.description,
    tagline: manifest.tagline,
    category: manifest.category,
    channel: manifest.channel,
    publisher: manifest.publisher,
    printer_specific: manifest.printer_specific ?? false,
    published_at: manifest.published_at,
    updated_at: manifest.updated_at,
    sdk_version: Number(manifest.sdk_version),
    doc_url: `${manifest.name}/doc/README.md`,
    download_url: `${manifest.name}-${manifest.version}.b3`,
  }
  copyIfPresent(entry, manifest, ['author', 'attributions', 'min_app_version', 'icon', 'homepage', 'picker', 'discovery'])
  applyLicenseUrl(entry, manifest)
  applyPackageFingerprint(entry, packageFingerprints)
  if (manifest.changelog) entry.changelog_url = `${manifest.name}/${manifest.changelog}`
  return entry
}

function isPluginAtom(manifest) {
  return !isCollection(manifest) && !isAdapter(manifest)
}

// The variables ride the entry: the store asks for them before install, and main sends their defaults.
function entryRequires(manifest) {
  const variables = Array.isArray(manifest.requires?.variables) ? manifest.requires.variables : []
  const declared = { capabilities: manifest.requires?.capabilities ?? [] }
  return variables.length > 0 ? { ...declared, variables } : declared
}

// What b3-builder stamps on a published entry, computed the same way, so a bundled plugin shows the
// same root label and is weighed for the same kinds of user before it goes.
function runasEntryFields(manifest) {
  const services = Array.isArray(manifest.install?.service) ? manifest.install.service : []
  return { declares_root: rootRunsPluginFiles(manifest), runas_classes: declaredRunasClasses(services) }
}

function buildIndexEntry(manifest, providers, packageFingerprints) {
  const entry = {
    name: manifest.name,
    title: manifest.title,
    version: manifest.version,
    description: manifest.description,
    tagline: manifest.tagline,
    category: manifest.category,
    channel: manifest.channel,
    publisher: manifest.publisher,
    printer_specific: manifest.printer_specific ?? false,
    published_at: manifest.published_at,
    updated_at: manifest.updated_at,
    requires: entryRequires(manifest),
    provides: (manifest.provides ?? []).map(serviceName),
    deps: resolveStoreDeps(manifest, providers),
    conflicts: manifest.conflicts ?? [],
    doc_url: `${manifest.name}/doc/README.md`,
    download_url: `${manifest.name}-${manifest.version}.b3`,
    ...runasEntryFields(manifest),
  }
  copyIfPresent(entry, manifest, ['icon', 'min_daemon_version', 'min_jinni_version', 'min_app_version', 'homepage', 'macros', 'config', 'author', 'sw_version', 'attributions', 'migration'])
  applyLicenseUrl(entry, manifest)
  applyPackageFingerprint(entry, packageFingerprints)
  const log = logSource(manifest)
  if (log) entry.log = log
  if (manifest.changelog) entry.changelog_url = `${manifest.name}/${manifest.changelog}`
  const endpoints = manifest.endpoints ?? []
  if (endpoints.length > 0) entry.endpoints = endpoints
  return entry
}

// Two manifests resolving to the same name@version would claim one download_url (and one staged doc
// dir) for two different file trees: one silently shadows the other. Always a misconfiguration
// (typically a channel-variant dir whose manifest was not given its own version), so fail loudly.
function assertUniqueAtoms(manifests) {
  const keys = manifests.map(atomKey)
  const duplicates = [...new Set(keys.filter((key, position) => keys.indexOf(key) !== position))]
  if (duplicates.length > 0) {
    throw new Error(`duplicate atoms (same name and version from more than one source dir): ${duplicates.join(', ')}`)
  }
}

// The publisher defaults to the placeholder so the pure-import path (the app's vitest, which loads this
// module without the sibling repos present) keeps working unchanged; a real buildBundle passes the
// fingerprint derived from the list key, and each packed .b3's fingerprint by its filename.
export function buildIndex(manifests, publisher = REGISTRY_PUBLISHER, packageFingerprints = {}) {
  assertUniqueAtoms(manifests)
  const sorted = [...manifests].sort((earlier, later) => earlier.name.localeCompare(later.name))
  const pluginManifests = sorted.filter(isPluginAtom)
  const collectionManifests = sorted.filter(isCollection)
  const providers = providerByService(pluginManifests)
  const plugins = pluginManifests.map((manifest) => buildIndexEntry(manifest, providers, packageFingerprints))
  const collections = collectionManifests.map(buildCollectionEntry)
  const adapters = sorted.filter(isAdapter).map((manifest) => buildAdapterEntry(manifest, packageFingerprints))
  const updated = latestUpdated([...plugins, ...collections, ...adapters])
  // Only a bundle carrying an adapter has the section, the same rule b3-builder's list assembler keeps.
  return {
    schema_version: INDEX_SCHEMA_VERSION,
    name: REGISTRY_NAME,
    publisher,
    updated,
    plugins,
    collections,
    lists: [],
    ...(adapters.length > 0 ? { adapters } : {}),
  }
}

// Docs stage into an id-keyed dir (per-channel docs are deferred), so when one id carries several
// atoms (stable + dev variant) only the FIRST source of a name stages its doc tree: id-sources come
// before variants, so the stable atom's docs win and the two never race rm/cp on one target dir.
export function firstSourcePerName(sources) {
  return sources.filter((source, position) => sources.findIndex((other) => other.name === source.name) === position)
}

// Stage each plugin's doc/ tree next to the index so the disk-relative doc_url/changelog_url
// and their media resolve from the registry root, exactly as a web host would serve them.
async function stageDocs(fsPromises, pathJoin, distDir, sources) {
  const { cp, rm, stat } = fsPromises
  await Promise.all(firstSourcePerName(sources).map(async ({ name, dir }) => {
    const sourceDoc = pathJoin(dir, 'doc')
    const targetDoc = pathJoin(distDir, name, 'doc')
    const hasDoc = await stat(sourceDoc).then((entry) => entry.isDirectory()).catch(() => false)
    await rm(targetDoc, { recursive: true, force: true })
    if (hasDoc) await cp(sourceDoc, targetDoc, { recursive: true })
  }))
}

// Recursively find every plugin source dir (one holding a manifest.json) under a root, bounded by
// depth and skipping build/scaffold dirs. A plugin dir is a leaf: once its manifest is found we stop
// descending (a plugin never nests another). A COLLECTION dir is NOT a leaf: a co-repo whose root
// manifest is the collection keeps its member plugins in sub-dirs, so stopping at the root hid every
// member from this bundler while pack-plugins.sh's own find still listed them, and the two sides must
// answer the same. The collection root itself is still a source: it carries the index entry members
// point at.
export async function findManifestDirs(readFile, readdir, join, root, depth) {
  if (depth < 0) return []
  const entries = await readdir(root, { withFileTypes: true }).catch(() => [])
  const rootManifest = entries.some((entry) => entry.isFile() && entry.name === 'manifest.json')
    ? await readManifestOrNull(readFile, join, root)
    : null
  if (rootManifest && !isCollection(rootManifest)) return [root]
  const subdirs = entries
    .filter((entry) => entry.isDirectory() && !SKIP_DIRS.has(entry.name))
    .map((entry) => join(root, entry.name))
  const nested = await Promise.all(subdirs.map((dir) => findManifestDirs(readFile, readdir, join, dir, depth - 1)))

  return rootManifest ? [root, ...nested.flat()] : nested.flat()
}

async function readManifestOrNull(readFile, join, dir) {
  const text = await readFile(join(dir, 'manifest.json'), 'utf8').catch(() => null)

  return text === null ? null : JSON.parse(text)
}

// A dir whose basename IS the plugin id owns that id. Two dirs can carry a manifest with the same id
// (a plugin sitting beside its own experiment build), and readdir hands them over in filesystem
// order, so leaving the winner to that order made this bundler and pack-plugins.sh disagree about
// which dir an id meant: the shell then deleted the .b3 this had just packed. Both sides now apply
// this same rule, so an id means one dir no matter who asks.
export function canonicalSourcePerId(sources) {
  const claimed = new Map()
  sources.forEach((source) => {
    if (outranksClaim(claimed.get(source.name), source)) claimed.set(source.name, source)
  })

  return [...claimed.values()]
}

function outranksClaim(holder, contender) {
  if (!holder) return true

  return basename(holder.dir) !== holder.name && basename(contender.dir) === contender.name
}

// Plugin sources discovered under the sibling `plugins/` tree, plus the daemon's and adapters' staged
// output (`daemon/dist/package`, `adapters/dist/package`). Neither repo holds its package as it ships
// (the daemon root would pack the whole repo as the payload, and an adapter package is composed from
// its bundled client, a merged manifest and its jinni trees); the staging scripts (run by
// pack-plugins.sh before this runs) produce a clean plugin-shaped dir instead.
// The display `name` is the manifest .name (the index entry and the staged-doc dir both key on it),
// independent of the directory layout. A dir listed in bundle.dev.json variantDirs is NEVER an id
// source, in release mode too: its manifest shares its id with the online atom, and a variant is a
// channel of that id rather than a claim on it. Variants enter only by explicit path, via
// variantSources.
async function pluginSources(readFile, readdir, join, workspaceRoot, variantDirPaths) {
  const roots = [
    join(workspaceRoot, 'plugins'),
    join(workspaceRoot, 'daemon', 'dist', 'package'),
    join(workspaceRoot, 'adapters', 'dist', 'package'),
  ]
  const dirLists = await Promise.all(roots.map((root) => findManifestDirs(readFile, readdir, join, root, DISCOVERY_MAX_DEPTH)))
  const found = await Promise.all(
    dirLists.flat().filter((dir) => !variantDirPaths.has(dir)).map(async (dir) => {
      const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'))
      return { name: manifest.name, dir, manifest }
    }),
  )

  return canonicalSourcePerId(found)
}

// scripts/bundle.json `bundle` is the RELEASE opt-in list of plugin ids to pack into the bundled
// index; everything else is served online (the default). Empty = online. The dev channel adds the
// dev curation on top (readDevCuration below); a release build never sees it.
async function readBundleList(readFile, join, scriptDir, file) {
  const text = await readFile(join(scriptDir, file), 'utf8').catch(() => '{}')
  return JSON.parse(text).bundle ?? []
}

// A dev-only channel variant: a plugin source dir (relative to the sibling plugins/ tree) bundled by
// explicit path so one id can carry an experiment atom beside its online stable atom, which the
// id-keyed `bundle` list cannot express. A dir whose files/ has not been built yet is skipped, so the
// index never points at a .b3 that has not been produced.
// A named dir that is NOT in the tree is a list that no longer matches the repos, and it is refused
// rather than dropped: dropping it silently is how the golden shrank once without anyone deciding to
// shrink it, the refresh writing the smaller claim and the next run reading that back as correct.
// A dir that is there but carries no built files/ stays a skip: a variant is built by its own repo,
// and a dev build must not depend on somebody having run that first.
async function variantSource(readFile, stat, join, pluginsRoot, relativeDir) {
  const dir = join(pluginsRoot, relativeDir)
  await stat(dir).catch(() => {
    throw new Error(`the plugin variant list names ${relativeDir}, which is not in the plugins tree`)
  })
  const built = await stat(join(dir, 'files')).then((entry) => entry.isDirectory()).catch(() => false)
  if (!built) return null
  const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'))
  return { name: manifest.name, dir, manifest }
}

// scripts/bundle.dev.json whole, so a caller can hand buildBundle the same shape in its place. That
// file is a developer's own scratch curation of what their local dev build packs; nothing that has to
// stay green may read it, or editing it turns someone else's check red.
async function readDevCuration(readFile, join, scriptDir) {
  const text = await readFile(join(scriptDir, 'bundle.dev.json'), 'utf8').catch(() => '{}')
  return JSON.parse(text)
}

async function readVariantDirs(readFile, join, scriptDir) {
  return (await readDevCuration(readFile, join, scriptDir)).variantDirs ?? []
}

export async function variantSources(readFile, stat, join, pluginsRoot, scriptDir) {
  if (!process.env.B3D_INCLUDE_DEV_BUNDLE) return []

  return variantSourcesIn(readFile, stat, join, pluginsRoot, await readVariantDirs(readFile, join, scriptDir))
}

async function variantSourcesIn(readFile, stat, join, pluginsRoot, variantDirs) {
  if (!process.env.B3D_INCLUDE_DEV_BUNDLE) return []
  const sources = await Promise.all(
    variantDirs.map((relativeDir) => variantSource(readFile, stat, join, pluginsRoot, relativeDir)),
  )

  return sources.filter(Boolean)
}

// Load b3-builder as a library (the @bespok3d/builder dev dependency, per ADR-0041's consumer 3/4: the
// app's build glue calls it per plugin dir). Lazy/dynamic so importing this module for its pure
// functions (as the app's tests do) never loads the builder; only a real buildBundle() run does.
async function importBuilderCore() {
  return import('@bespok3d/builder')
}

// Bake a not-yet-baked payload, then refuse to pack an unbaked one (ADR-0036 R2). This glue packs via
// b3-builder's packIfChanged primitive, not its full pipeline, so the pipeline's own bake + gate steps
// never run on the bundled build; it enforces the same class-aware invariant by calling the core's
// bakePlugin + assertBaked itself. This is where retired pack-plugins.sh ensure_baked's two jobs now live:
// bakePlugin bakes the presence-driven Python deps (a bundled plugin's baked wheels / site-packages are
// gitignored, so a fresh checkout produces them here), and assertBaked is the refuse-to-pack gate. A
// plugin declaring no payload to bake (the mesh-VPN binaries ship their files/ committed) is untouched.
function ensureBaked(builder, source) {
  if (builder.bakedGaps(source).length > 0) builder.bakePlugin(source)
  builder.assertBaked(source)
}

// A collection ships no files/, so it has nothing to bake or pack.
function packableSources(sources) {
  return sources.filter((source) => !isCollection(source.manifest))
}

// Baking runs before the dev build number is handed out, because baking writes into files/ and the
// number moves on the fingerprint of what gets packed.
function bakeSources(builder, sources) {
  packableSources(sources).forEach((source) => ensureBaked(builder, source))
}

// A test build over a throwaway pinned workspace cannot bake: a bake needs Docker and the network, and
// the committed tree at a pin holds no baked payload. It writes a stand-in where the payload would be
// instead, so the plugin still packs and lands in the same index and archive set a baked build gives.
// A release never asks for it, so a release still bakes and still refuses an unbaked payload.
const UNBAKED_STAND_IN_FILE = 'b3-unbaked-stand-in.txt'

async function standInUnbakedPayload(fsPromises, join, builder, source) {
  const gaps = builder.bakedGaps(source)
  if (gaps.length === 0) return
  await fsPromises.mkdir(join(source.dir, 'files'), { recursive: true })
  await fsPromises.writeFile(join(source.dir, 'files', UNBAKED_STAND_IN_FILE), `${gaps.join('\n')}\n`)
}

// The stand-ins are written into the source dirs, so they are refused anywhere but a workspace the
// caller made to throw away: on the sibling repos they would land in a developer's working copy.
function assertStandInsInThrowawayWorkspace(request) {
  if (!request.standInUnbakedPayloads) return
  if (!request.workspaceRoot) {
    throw new Error('stand-in payloads are only written into a throwaway workspace: pass workspaceRoot')
  }
  if (resolve(request.workspaceRoot) === dirname(resolve(request.sourceRoot))) {
    throw new Error('stand-in payloads are only written into a throwaway workspace, never into the sibling repos')
  }
}

async function preparePayloads(request, fsPromises, join, builder, sources) {
  if (!request.standInUnbakedPayloads) {
    bakeSources(builder, sources)
    return
  }
  await Promise.all(packableSources(sources).map((source) => standInUnbakedPayload(fsPromises, join, builder, source)))
}

// Pack via b3-builder's skip-if-unchanged mode: the app's dev/release build glue always wants it, so an
// iterating build only repacks what actually changed.
function packSources(builder, sources, outputDir) {
  const version = builder.builderVersion()

  return packableSources(sources).map((source) => builder.packIfChanged(source.manifest, source.dir, outputDir, version))
}

// The dev build reads Live to know what is not released. A caller that passes its own curation (a
// test, the golden) keeps the bundle to that curation and reads nothing over the network.
async function liveVersionsFor(request, workspaceRoot, fsPromises, join, builder) {
  if (request.liveVersions !== undefined) return request.liveVersions
  if (request.channel !== 'dev' || request.devCuration) return null

  return readLiveVersions(fsPromises, join, workspaceRoot, builder, (line) => process.stderr.write(`${line}\n`))
}

function autoIncludesUnreleased(request) {
  return request.channel === 'dev' && (request.liveVersions !== undefined || !request.devCuration)
}

// Every discovered plugin that is not on Live joins the dev bundle, except an id a variant dir already
// carries: the variant is that id's dev build.
function unreleasedExtras(allSources, bundled, variantNames, liveVersionSet) {
  return allSources.filter(
    (source) => !bundled.has(source.name) && !variantNames.has(source.name) && isUnreleased(source.manifest, liveVersionSet),
  )
}

// What the dev build stamps -dev.N on: every unreleased source except a release-bundled id, which ships
// under its own version (the daemon's version also lives in its runtime, which a stamp would not reach).
function stampableSources(request, idSources, variants, releaseIds, liveVersionSet) {
  if (request.channel !== 'dev') return []
  const candidates = [...idSources.filter((source) => !releaseIds.has(source.name)), ...variants]

  return candidates.filter((source) => isUnreleased(source.manifest, liveVersionSet))
}

// The counter key is the source dir's place in the workspace, so the counter file stays valid when the
// build reads a new pinned workspace each time. It keeps the "../" the keys carried when the plugins
// were always read beside the app repo, so the counters already written still match.
export function devStampEntries(builder, workspaceRoot, path, stampable) {
  const version = builder.builderVersion()

  return stampable.map((source) => ({
    dir: source.dir,
    key: path.join('..', path.relative(workspaceRoot, source.dir)),
    name: source.name,
    version: source.manifest.version,
    fingerprint: builder.pluginFingerprint(source.dir, version),
  }))
}

function withVersion(source, version) {
  if (!version) return source

  return { ...source, manifest: { ...source.manifest, version } }
}

// name<TAB>version of every package just packed, for pack-plugins.sh to keep while it prunes.
async function writePackedVersions(fsPromises, join, outputDir, sources) {
  const lines = packableSources(sources).map((source) => `${source.name}\t${source.manifest.version}\n`)
  await fsPromises.writeFile(join(outputDir, PACKED_VERSIONS_FILE), lines.join(''))
}

// A bundle-list id that matches no discovered source is refused rather than dropped, for the same
// reason variantSource refuses a missing dir: a pack that exits 0 with a listed plugin quietly
// missing is how a bundle shrinks without anyone deciding to shrink it, and the next golden refresh
// would write the smaller claim back as correct.
function assertBundleResolved(bundledIds, idSources) {
  const resolvedNames = new Set(idSources.map((source) => source.name))
  const unresolved = [...bundledIds].filter((id) => !resolvedNames.has(id))
  if (unresolved.length === 0) return

  throw new Error(`the bundle list names ${unresolved.join(', ')}, which match no plugin source in the tree`)
}

// A release build ships what enrollment and the store install directly, so an unsigned package inside
// one is not a warning-worthy state the way a dev build's is (bundle-signing.mjs peels a stale
// signature there on purpose): it is a package the app can only ever rate 'unknown', shipped from the
// one place that claims to be the real release. Refuse before packing rather than warn after signing.
// Channel 'dev' is exempt on purpose, so a keyless local build keeps working.
function assertSignedForRelease(channel, signingKey, sources) {
  if (channel !== 'release' || signingKey) return
  const packable = sources.filter((source) => !isCollection(source.manifest))
  if (packable.length === 0) return

  throw new Error(
    `${SIGNING_KEY_VAR} is required to build channel 'release' with ${packable.length} bundled package(s); an unsigned release would ship package(s) the app can only ever rate 'unknown'. Set ${SIGNING_KEY_VAR}, or build with --channel dev for local development.`,
  )
}

// The full monorepo bundle build: discover the release + (channel === 'dev' ? dev : nothing) bundled
// ids plus their dev-only channel variants, and in a dev build every plugin not on Live; bake each,
// give each unreleased one its -dev.N build number, pack it into a .b3, assemble the "Bespok3d
// Official" index, stage each plugin's doc tree beside the index, and write index.json. This is what
// pack-plugins.sh's build_core delegates to; pruning stale .b3 across repeated invocations stays
// pack-plugins.sh's own concern, fed by the packed-versions list written here.
export async function buildBundle(request) {
  assertStandInsInThrowawayWorkspace(request)
  const { sourceRoot, outputDir, channel, devCuration } = request
  const fsPromises = await import('node:fs/promises')
  const { readFile, readdir, mkdir, stat } = fsPromises
  const path = await import('node:path')
  const { join } = path

  const scriptDir = join(sourceRoot, 'scripts')
  const workspaceRoot = request.workspaceRoot ?? join(sourceRoot, '..')
  const pluginsRoot = join(workspaceRoot, 'plugins')

  const releaseIds = new Set(await readBundleList(readFile, join, scriptDir, 'bundle.json'))
  const devBundle = devCuration ?? await readDevCuration(readFile, join, scriptDir)
  const devIds = channel === 'dev' ? new Set(devBundle.bundle ?? []) : new Set()
  const bundled = new Set([...releaseIds, ...devIds])
  // Taken unconditionally, release channel included: a variant dir's manifest deliberately shares its
  // id with the online atom, so it must never be discovered as that id's SOURCE dir in any channel (see
  // pluginSources' own comment). Only the actual dev-only VARIANT SOURCING below (variantSourcesIn, via
  // B3D_INCLUDE_DEV_BUNDLE) is channel-gated.
  const variantRelDirs = devBundle.variantDirs ?? []
  const variantDirPaths = new Set(variantRelDirs.map((relDir) => join(pluginsRoot, relDir)))

  const allSources = await pluginSources(readFile, readdir, join, workspaceRoot, variantDirPaths)
  const listedSources = allSources.filter((source) => bundled.has(source.name))
  assertBundleResolved(bundled, listedSources)
  if (channel === 'dev') {
    process.env.B3D_INCLUDE_DEV_BUNDLE = '1'
  } else {
    delete process.env.B3D_INCLUDE_DEV_BUNDLE
  }
  const variants = await variantSourcesIn(readFile, stat, join, pluginsRoot, variantRelDirs)

  await mkdir(outputDir, { recursive: true })
  const builder = await importBuilderCore()
  const liveVersionSet = await liveVersionsFor(request, workspaceRoot, fsPromises, join, builder)
  const variantNames = new Set(variants.map((variant) => variant.name))
  const extras = autoIncludesUnreleased(request) ? unreleasedExtras(allSources, bundled, variantNames, liveVersionSet) : []
  const idSources = [...listedSources, ...extras]
  const plainSources = [...idSources, ...variants]
  const signingKey = process.env[SIGNING_KEY_VAR]
  assertSignedForRelease(channel, signingKey, plainSources)

  await assertDocVideosWithinCap(fsPromises, join, packableSources(plainSources))
  await preparePayloads(request, fsPromises, join, builder, plainSources)
  const stampable = stampableSources(request, idSources, variants, releaseIds, liveVersionSet)
  const versionByDir = await stampDevVersions(fsPromises, join, outputDir, devStampEntries(builder, workspaceRoot, path, stampable))
  const sources = plainSources.map((source) => withVersion(source, versionByDir.get(source.dir)))
  const packages = packSources(builder, sources, outputDir)

  // The publisher is resolved BEFORE anything is stamped or signed, and the same value reaches all three
  // artifacts (the packed manifests, the catalog entries, the index header): a plugin source manifest
  // cannot know which key will sign its release, so it carries a placeholder and the build that signs
  // overwrites it. Stamping precedes signing because the signature covers the manifest bytes it rewrites.
  const publisher = await listPublisher(fsPromises, join, workspaceRoot, builder, REGISTRY_PUBLISHER, signingKey)
  stampPublisher(builder, packages, publisher)
  const { peeled } = await signPackages(builder, packages, signingKey)

  const fingerprints = Object.fromEntries(packages.map((packed) => [packed.filename, packed.fingerprint]))
  const index = buildIndex(sources.map((source) => ({ ...source.manifest, publisher })), publisher, fingerprints)

  await stageDocs(fsPromises, join, outputDir, sources)
  await writePackedVersions(fsPromises, join, outputDir, sources)
  const indexBytes = `${JSON.stringify(index, null, 2)}\n`
  const signed = await writeSignedIndex(fsPromises, join(outputDir, 'index.json'), indexBytes, signingKey, builder)

  return { packages, index, sources, signed, peeled }
}

async function main() {
  const { parseArgs } = await import('node:util')
  const path = await import('node:path')
  const url = await import('node:url')
  const { values } = parseArgs({
    options: {
      source: { type: 'string' },
      out: { type: 'string' },
      channel: { type: 'string' },
      workspace: { type: 'string' },
    },
  })
  const ownScriptDir = path.dirname(url.fileURLToPath(import.meta.url))
  const sourceRoot = values.source ?? path.dirname(ownScriptDir)
  const outputDir = values.out ?? path.join(sourceRoot, 'dist', 'plugins')
  const channel = values.channel === 'dev' ? 'dev' : 'release'

  const workspaceRoot = values.workspace ?? path.dirname(sourceRoot)

  const { packages, index, signed, peeled } = await buildBundle({ sourceRoot, workspaceRoot, outputDir, channel })
  process.stdout.write(`Wrote ${path.join(outputDir, 'index.json')} (${index.plugins.length} plugins, ${index.collections.length} collections, ${index.adapters?.length ?? 0} adapters); packed ${packages.length} package(s)\n`)
  // An unsigned bundle is a legitimate build state, but a silent one is how a whole build stayed
  // unsigned unnoticed, so every run says which of the two it produced.
  process.stdout.write(signed
    ? `Signed index.json.sig + ${packages.length} package manifest(s) as publisher ${index.publisher}\n`
    : `No ${SIGNING_KEY_VAR}: bundle is UNSIGNED (packages install at trust tier 'unknown'), ${peeled} stale signature(s) removed\n`)
}

if (process.argv[1] && process.argv[1].endsWith('app-bundle.mjs')) {
  main().catch((error) => {
    process.stderr.write(`app-bundle failed: ${error.message}\n`)
    process.exit(1)
  })
}
