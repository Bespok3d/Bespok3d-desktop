// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The relocation rail (relay packet 4): proves app-bundle.mjs's buildBundle() still reproduces the
// pre-consolidation monorepo bundle (the bundled index content, the packed .b3 filename set, and the
// staged doc content), against the golden relocated here from b3-builder/test/golden/monorepo (the
// ONLY consumer of that golden was the now-deleted compat quarantine). Per the watch-point, this
// compares PARSED CONTENT, never raw bytes or key order.
//
// WHICH PLUGINS IT BUILDS. The golden's own bundled-plugins.json, never scripts/bundle.dev.json: that
// file is a developer's scratch curation of their local dev build, and a rail that read it would go
// red the moment someone trimmed their own list. Editing the dev list is free; editing the fixture is
// a deliberate change to what the golden claims.
//
// WHAT THE GOLDEN MAY AND MAY NOT PIN. buildBundle passes plugin-content fields (version, dates, the
// version-bearing .b3 filename) straight through from each manifest, so a golden that froze their
// VALUES asserted the plugins' content rather than buildBundle's orchestration, and every legitimate
// plugin release turned this rail red: it sat red on camera-hw-accel 0.1.6 -> 0.1.8 plus two rebaked
// dev hashes, none of which say anything about the code under test. Those fields are now asserted by
// SHAPE and the golden pins everything else exactly. Staged docs are checked against the SOURCE doc
// tree rather than a frozen digest map, which is strictly stronger (it proves a faithful copy of what
// actually ships) and cannot rot.
//
// A SECOND rail further down does pin those values, deliberately: a fixture that no longer describes
// the plugins as they are now is a real defect (the app would advertise versions the store cannot hand
// out), and it is only reasonable to assert BECAUSE `npm run golden:refresh` now clears it in one
// command. Keep the two apart: this rail is about buildBundle's orchestration and must stay quiet on a
// plugin release; that one is about the fixture being current.
//
// This does not re-verify .b3 archive content byte-for-byte: that invariant is b3-builder's own
// equivalence rail's job (it exercises packIfChanged/packPlugin directly against real plugin dirs).
// This rail's job is the app-side orchestration: did buildBundle() discover the right plugins, produce
// the right catalog entries, and stage the right doc files.
//
// Run with: node --test scripts/test/app-bundle.test.mjs

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { buildBundle, buildIndex, canonicalSourcePerId, findManifestDirs, firstSourcePerName } from '../app-bundle.mjs'
import { SIGNING_KEY_VAR } from '../bundle-signing.mjs'
import {
  GOLDEN_DIR,
  PLUGIN_SOURCES_DIR,
  REFRESH_COMMAND,
  buildGoldenBundle,
  goldenDevCuration,
  goldenIndexText,
  hasPluginSources,
  packedArchiveStems,
  readGoldenArchives,
  readGoldenIndexText,
  withoutWorkingCopyHashes,
} from '../monorepo-golden.mjs'
import {
  APP_REPO_DIR,
  WORKSPACE_DIR,
  builderAdapterPackage,
  builderCore,
  builderDependency,
  makeScratchOutputDir,
} from './builder-checkout.mjs'

// A checkout of this repo ALONE has no plugin repos beside it, so the rails that build a real bundle
// have nothing to build one from. That is a supported checkout (the contributor who cloned only the
// app), not a red gate on their first run: they stand down and say why. Inside the workspace the tree
// is there and they run, so this can never quietly stand in for the real thing.
const NEEDS_PLUGIN_SOURCES = hasPluginSources() ? {} : { skip: `no plugin repos at ${PLUGIN_SOURCES_DIR}` }

// One real bundle for the whole file: a run writes ~60MB of packages,
// and every rail below asks a different question of the same build.
const goldenBundleRun = { built: null }

function bundledOnce() {
  goldenBundleRun.built ??= buildBundleForRails()

  return goldenBundleRun.built
}

async function buildBundleForRails() {
  const outputDir = makeScratchOutputDir('app-bundle-')
  const built = await buildGoldenBundle(outputDir)

  return { ...built, outputDir }
}

function loadGolden(name) {
  return JSON.parse(readFileSync(join(GOLDEN_DIR, name), 'utf8'))
}

function sha256Hex(data) {
  return createHash('sha256').update(data).digest('hex')
}

function filesUnder(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name)
    return entry.isDirectory() ? filesUnder(full) : [full]
  })
}

// Every file under each `<name>/doc/` tree staged beside the bundled index, as
// { "<name>/doc/<relpath>": sha256 }.
function describeStagedDocs(root) {
  const plugins = readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory())
  const pairs = plugins.flatMap((plugin) => {
    const docDir = join(root, plugin.name, 'doc')
    if (!existsSync(docDir)) return []
    return filesUnder(docDir).map((absPath) => [relative(root, absPath), sha256Hex(readFileSync(absPath))])
  })
  return Object.fromEntries(pairs)
}

// The same shape read off the SOURCE doc trees: what a faithful staging pass must have produced.
// Reuses buildBundle's own first-source-per-name rule rather than restating it, so the expectation
// cannot drift from the staging it checks (one id can carry a stable atom plus a dev variant, and
// only the stable one's docs stage).
function describeSourceDocs(sources) {
  const pairs = firstSourcePerName(sources).flatMap((source) => {
    const docDir = join(source.dir, 'doc')
    if (!existsSync(docDir)) return []
    return filesUnder(docDir).map((absPath) =>
      [join(source.name, 'doc', relative(docDir, absPath)), sha256Hex(readFileSync(absPath))])
  })
  return Object.fromEntries(pairs)
}

// A catalog entry with the manifest-passthrough fields blanked, so the golden pins what buildBundle
// DERIVES and never what the plugins happen to ship this week. Shape is asserted separately.
// `publisher` is blanked for the opposite reason (it is derived from whichever key the build carries,
// so its value belongs to the key and not to the golden) and is bought back below by an assertion that
// every entry names the same publisher as the index header. `sw_version` (the packaged upstream
// version) and `author` (the display name) are manifest passthrough too: `sw_version` bumps on every
// wrapper upgrade exactly like `version`, so freezing its value would rot this rail red the same way.
// `fingerprint` is the packed source digest, so it moves on every plugin edit; the rail buys it back by
// asserting each entry carries the fingerprint of the .b3 it points at.
const PASSTHROUGH_FIELDS = ['version', 'updated_at', 'download_url', 'publisher', 'sw_version', 'author', 'fingerprint']

function withoutPassthroughValues(entry) {
  const blanked = PASSTHROUGH_FIELDS.filter((field) => field in entry).map((field) => [field, `<${field}>`])
  return { ...entry, ...Object.fromEntries(blanked) }
}

// `publisher` joins the blanked set for the same reason as the passthrough fields: it is DERIVED from
// a key (the signing key when the build has one, the checked-in list key otherwise), so its value
// belongs to whichever key is in play, not to buildBundle's orchestration. What the blanking gives up
// is bought back below, by the drift test that pins it to the key the app itself trusts, which is a
// stronger claim than the frozen literal ever made.
function withoutVolatileValues(index) {
  return {
    ...index,
    publisher: '<publisher>',
    updated: '<updated>',
    plugins: index.plugins.map(withoutPassthroughValues),
    collections: index.collections.map(withoutPassthroughValues),
    ...(index.adapters ? { adapters: index.adapters.map(withoutPassthroughValues) } : {}),
  }
}

// What the blanking gives up, bought back as a shape assertion: a passthrough field may move, but it
// still has to be a well-formed value and the .b3 filename still has to agree with the entry it serves.
function assertPassthroughWellFormed(entry) {
  assert.match(entry.version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/, `${entry.name}: malformed version`)
  assert.match(entry.updated_at, /^\d{4}-\d{2}-\d{2}/, `${entry.name}: malformed updated_at`)
  if (!('download_url' in entry)) return
  assert.equal(entry.download_url, `${entry.name}-${entry.version}.b3`, `${entry.name}: download_url disagrees with version`)
}

const LIST_PUBLIC_KEY_PATH = join(WORKSPACE_DIR, 'main-index', 'keys', 'bespok3d-list.pub.asc')

// The list key lives in the main-index repo, which a checkout of this repo alone does not have.
const NEEDS_LIST_PUBLIC_KEY = existsSync(LIST_PUBLIC_KEY_PATH) ? {} : { skip: `no list public key at ${LIST_PUBLIC_KEY_PATH}` }
const APP_VERIFY_PATH = join(APP_REPO_DIR, 'src', 'main', 'registry', 'resolve', 'verify.ts')

// The armored key the APP carries as its trust anchor, read out of its source rather than imported:
// this is a .mjs node test and verify.ts is renderer-side TypeScript, so the key block is lifted
// textually. Nothing else in that file matches a PGP public key block.
function appPinnedPublicKey() {
  const source = readFileSync(APP_VERIFY_PATH, 'utf8')
  const keyBlock = source.match(/-----BEGIN PGP PUBLIC KEY BLOCK-----[\s\S]*?-----END PGP PUBLIC KEY BLOCK-----/)
  assert.ok(keyBlock, `${APP_VERIFY_PATH} no longer carries an armored public key block`)

  return keyBlock[0]
}

test('buildBundle (dev channel) reproduces the pre-consolidation monorepo golden', { timeout: 300_000, ...NEEDS_PLUGIN_SOURCES }, async () => {
  const { packages, index, sources, outputDir } = await bundledOnce()

  assert.deepEqual(withoutVolatileValues(index), withoutVolatileValues(loadGolden('index.json')))

  // The buy-back for blanking `publisher` above, and a stronger claim than the frozen literal made:
  // an UNSIGNED build (this one carries no signing key) advertises the org's published list key, so
  // an offline bundle names the same identity the online index does rather than a typed-in constant.
  const core = await builderCore()
  assert.equal(index.publisher, await core.publicKeyFingerprint(readFileSync(LIST_PUBLIC_KEY_PATH, 'utf8')))

  // Every catalog entry names the identity the build derived, never the placeholder its source repo
  // shipped: an entry offering a package under a publisher the package itself does not name is two
  // claims that can disagree, and the disagreement surfaces as a refused install, not a wrong label.
  const catalogEntries = [...index.plugins, ...index.collections, ...(index.adapters ?? [])]
  const entryPublishers = catalogEntries.map((entry) => entry.publisher)
  assert.deepEqual([...new Set(entryPublishers)], [index.publisher])
  catalogEntries.forEach(assertPassthroughWellFormed)

  assert.deepEqual(packedArchiveStems(packages), readGoldenArchives(), STALE_GOLDEN_MESSAGE)

  // The pack and the index must name the same artifacts: a .b3 the catalog does not point at is
  // unreachable, and a download_url with no .b3 behind it is a broken install.
  const downloadable = [...index.plugins, ...(index.adapters ?? [])]
  const advertised = downloadable.filter((entry) => 'download_url' in entry).map((entry) => entry.download_url).sort()
  assert.deepEqual(packages.map((packed) => packed.filename).sort(), advertised)

  // The app compares a catalog entry's fingerprint with the manifest on the printer, so an entry that
  // names any value other than the one packed into its .b3 offers a rebuild that is never installed.
  const packedFingerprints = Object.fromEntries(packages.map((packed) => [packed.filename, packed.fingerprint]))
  downloadable.forEach((entry) => assert.equal(entry.fingerprint, packedFingerprints[entry.download_url], `${entry.name}: fingerprint is not the packed one`))

  assert.deepEqual(describeStagedDocs(outputDir), describeSourceDocs(sources))
})

// The rail above blanks the manifest-passthrough values on purpose, so it stays quiet when a plugin
// ships a release. Something still has to notice that the committed fixture no longer describes the
// plugins as they are now: an app built against a stale fixture advertises versions the store cannot
// hand out. This is that check, and it is only sane BECAUSE the refresh command exists: the fix is one
// command, never a hand-edit of the fixture.
const STALE_GOLDEN_MESSAGE = `the committed golden no longer matches the plugin manifests. Run \`${REFRESH_COMMAND}\` and commit the result with the manifest change that caused it.`

test('the committed golden is what the refresh command produces', { timeout: 300_000, ...NEEDS_PLUGIN_SOURCES }, async () => {
  const { index } = await bundledOnce()

  // Content first, so a drift reports as a readable field diff rather than as two walls of JSON, then
  // the bytes, which also catch a fixture that was re-ordered or re-indented by hand.
  assert.deepEqual(withoutWorkingCopyHashes(index), JSON.parse(readGoldenIndexText()), STALE_GOLDEN_MESSAGE)
  assert.equal(goldenIndexText(index), readGoldenIndexText(), STALE_GOLDEN_MESSAGE)
})

// The rails build what bundled-plugins.json names, and NOTHING here reads scripts/bundle.dev.json: a
// developer trimming their own dev list must never turn someone else's check red (it did, on
// 2026-07-30). This fails if the golden is ever wired back to that file, because the index it produced
// would then describe whatever list the developer happens to carry instead of the fixture's own.
test('the golden describes the plugin set its own fixture names', () => {
  const claimed = JSON.parse(readGoldenIndexText())
  const described = [...claimed.plugins, ...claimed.collections, ...(claimed.adapters ?? [])].map((entry) => entry.name)

  assert.deepEqual([...new Set(described)].sort(), [...goldenDevCuration().bundle].sort(), STALE_GOLDEN_MESSAGE)
})

// The golden rails above need the sibling plugins/ tree and stand down without it, so a bare app-only
// checkout has nothing guarding the one pair of packages enrollment cannot run without. This needs only
// the daemon and adapters siblings staged (not the plugins/ tree), builds the release channel alone (the
// daemon plus each adapter package, no plugin sources), and fails the moment one drops out of
// bundle.json or discovery stops finding its staged source: the two ways "the bundled set loses a
// package" happens in practice.
const DAEMON_PACKAGE_DIR = join(WORKSPACE_DIR, 'daemon', 'dist', 'package')
const ADAPTERS_PACKAGE_DIR = join(WORKSPACE_DIR, 'adapters', 'dist', 'package')
const NEEDS_STAGED_SYSTEM_PACKAGES =
  existsSync(DAEMON_PACKAGE_DIR) && existsSync(ADAPTERS_PACKAGE_DIR)
    ? {}
    : { skip: 'daemon/adapters not staged; run scripts/pack-plugins.sh first' }

// The adapter is never a store install, so it rides in the index's adapters[] section, and the app
// opens the .b3 that entry points at as its offline floor: the entry has to name a packed archive and
// that archive's own fingerprint, or enrollment with no network has nothing it can open.
function assertShipsTheU1Adapter(index, packages) {
  const adapterEntries = index.adapters ?? []
  assert.deepEqual(adapterEntries.map((entry) => entry.name), ['snapmaker-u1'], 'release bundle lost the U1 adapter package enrollment needs')
  assert.ok(!index.plugins.some((entry) => entry.name === 'snapmaker-u1'), 'the U1 adapter must not be offered as a store plugin')
  const packed = packages.find((candidate) => candidate.filename === adapterEntries[0].download_url)
  assert.ok(packed, `the U1 adapter entry points at ${adapterEntries[0].download_url}, which was not packed`)
  assert.equal(adapterEntries[0].fingerprint, packed.fingerprint, 'the U1 adapter entry does not carry its packed fingerprint')
}

test(
  'the release bundle always carries the packages enrollment depends on',
  { timeout: 120_000, ...NEEDS_STAGED_SYSTEM_PACKAGES },
  async () => {
    const bundleList = JSON.parse(readFileSync(join(APP_REPO_DIR, 'scripts', 'bundle.json'), 'utf8')).bundle
    assert.deepEqual([...bundleList].sort(), ['bespok3d-daemon', 'snapmaker-u1'])

    const openpgp = builderDependency('openpgp')
    const generated = await openpgp.generateKey({
      userIDs: [{ name: 'Throwaway Bundle Signer', email: 'signer@example.invalid' }],
      format: 'object',
    })
    const outputDir = makeScratchOutputDir('release-bundle-')
    const savedKey = process.env[SIGNING_KEY_VAR]
    process.env[SIGNING_KEY_VAR] = generated.privateKey.armor()
    try {
      const { index, packages } = await buildBundle({ sourceRoot: APP_REPO_DIR, outputDir, channel: 'release' })
      const shippedNames = index.plugins.map((entry) => entry.name)

      assert.ok(shippedNames.includes('bespok3d-daemon'), 'release bundle lost the daemon package enrollment needs')
      assertShipsTheU1Adapter(index, packages)
      assert.equal(
        packages.length,
        2,
        `release bundle should pack exactly the daemon and the U1 adapter, got: ${packages.map((packed) => packed.filename).join(', ')}`,
      )
    } finally {
      if (savedKey === undefined) delete process.env[SIGNING_KEY_VAR]
      else process.env[SIGNING_KEY_VAR] = savedKey
    }
  },
)

// Item 6 acceptance, half one: a release ships what enrollment and the store install directly, so an
// unsigned package there is a package the app can only ever rate 'unknown', not a warning-worthy state
// the way a dev build's is. Save/restore the env var around the assertion so this test never depends on
// (or leaks into) whatever the ambient shell happens to have set.
test(
  'a release build refuses to ship an unsigned bundled package',
  { timeout: 120_000, ...NEEDS_STAGED_SYSTEM_PACKAGES },
  async () => {
    const outputDir = makeScratchOutputDir('unsigned-release-')
    const savedKey = process.env[SIGNING_KEY_VAR]
    delete process.env[SIGNING_KEY_VAR]
    try {
      await assert.rejects(
        buildBundle({ sourceRoot: APP_REPO_DIR, outputDir, channel: 'release' }),
        (error) => error.message.includes(SIGNING_KEY_VAR),
      )
    } finally {
      if (savedKey === undefined) delete process.env[SIGNING_KEY_VAR]
      else process.env[SIGNING_KEY_VAR] = savedKey
    }
  },
)

// Item 6 acceptance, half two: the refusal is release-only, so a keyless local/dev build must keep
// working. The empty devCuration override skips bundle.dev.json and the sibling plugins/ tree, so this
// needs only the same staged daemon+adapters packages as the refusal test above.
test(
  'a keyless dev build still succeeds',
  { timeout: 120_000, ...NEEDS_STAGED_SYSTEM_PACKAGES },
  async () => {
    const outputDir = makeScratchOutputDir('keyless-dev-')
    const savedKey = process.env[SIGNING_KEY_VAR]
    delete process.env[SIGNING_KEY_VAR]
    try {
      const { packages } = await buildBundle({
        sourceRoot: APP_REPO_DIR,
        outputDir,
        channel: 'dev',
        devCuration: { bundle: [], variantDirs: [] },
      })

      assert.equal(packages.length, 2, 'keyless dev build should still pack the two staged system packages')
    } finally {
      if (savedKey === undefined) delete process.env[SIGNING_KEY_VAR]
      else process.env[SIGNING_KEY_VAR] = savedKey
    }
  },
)

// The other half of the buy-back, and the drift guard the mirror rule demands: the list public key is
// checked in TWICE (main-index/keys, which the bundled build derives its publisher from, and inside the
// app's verify.ts, which the app pins as its install-time trust anchor). If those two ever name different
// keys, every bundled package the app installs is refused as signed-by-an-unpinned-key, which is a hard
// PackageRefusedError rather than a downgrade. This fails the moment one side is rotated without the other.
test('the key the bundled build signs with is the key the app pins as its trust anchor', { ...NEEDS_LIST_PUBLIC_KEY }, async () => {
  const core = await builderCore()

  const listKeyFingerprint = await core.publicKeyFingerprint(readFileSync(LIST_PUBLIC_KEY_PATH, 'utf8'))
  const appAnchorFingerprint = await core.publicKeyFingerprint(appPinnedPublicKey())

  assert.equal(listKeyFingerprint, appAnchorFingerprint)
})

// Single-source-of-truth guard (relay packet 4 fix). app-bundle.mjs does not import b3-builder's
// core on its pure buildIndex path (the app's vitest loads buildIndex without loading the builder),
// so it MIRRORS the canonical catalog-entry primitives. Per the SoT rule, an unavoidable mirror
// gets a drift test that fails on divergence. This asserts the app's bundled index entry agrees with
// b3-builder's canonical sharedEntryFields on every field the two flavors SHARE. The app entry adds
// resolved deps + a disk-relative doc_url + a download_url on top: that is the caller-specific flavor,
// deliberately not shared, so it is not asserted here.
test('bundled index entry does not drift from b3-builder core on the shared catalog base', async () => {
  const core = await builderCore()
  const manifest = {
    name: 'sample-plugin',
    title: 'Sample Plugin',
    version: '1.2.3',
    description: 'A representative plugin exercising every shared catalog field.',
    tagline: 'Does a representative thing.',
    category: 'utility',
    channel: 'stable',
    publisher: 'sample-publisher',
    printer_specific: true,
    published_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-02-02T00:00:00Z',
    provides: [{ service: 'sample-service' }],
    conflicts: ['other-plugin'],
    requires: { capabilities: ['camera'] },
    icon: 'icon.svg',
    min_daemon_version: '0.10.0',
    min_app_version: '0.7.8',
    homepage: 'https://example.com',
    macros: { SAMPLE: 'value' },
    config: { key: 'value' },
    changelog: 'CHANGELOG.md',
    license: 'https://example.com/sample-publisher/sample-plugin/blob/main/doc/LICENSE',
    attributions: '# Credits\n\nSample upstream project, under its own licence.\n',
    endpoints: [{ path: '/sample' }],
  }

  const appEntry = buildIndex([manifest]).plugins[0]
  const coreShared = core.sharedEntryFields(manifest)

  Object.keys(coreShared).forEach((field) => {
    assert.deepEqual(appEntry[field], coreShared[field], `shared catalog field "${field}" drifted from b3-builder core`)
  })
})

// The same mirror rule for the adapters[] entry: app-bundle.mjs writes the offline copy's entry the way
// b3-builder writes the published one, so the app reads one shape whichever list it came from. The app
// entry adds the packed fingerprint, and the builder's atom keeps `kind` only for routing, so neither
// is compared. The links are the app's own flavor (disk-relative), so they are pinned here and handed
// to the builder, never read back off the entry under test.
const BUNDLED_ADAPTER_DOWNLOAD_URL = 'sample-printer-1.2.0-pre.b3'
const BUNDLED_ADAPTER_DOC_URL = 'sample-printer/doc/README.md'

test('bundled adapter entry does not drift from b3-builder core', async () => {
  const adapterPackage = await builderAdapterPackage()
  const manifest = {
    kind: 'adapter',
    name: 'sample-printer',
    title: 'Sample Printer',
    version: '1.2.0-pre',
    description: 'A representative adapter exercising every adapter catalog field.',
    tagline: 'Teaches the app one printer.',
    category: 'adapter',
    channel: 'stable',
    publisher: 'sample-publisher',
    printer_specific: true,
    published_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-02-02T00:00:00Z',
    author: 'Sample Author',
    attributions: '# Credits\n\nSample upstream project.\n',
    min_app_version: '0.7.8',
    license: 'https://example.com/sample-publisher/adapters/blob/main/LICENSE',
    sdk_version: 1,
    client: 'files/client.js',
    icon: 'icon.svg',
    homepage: 'https://example.com',
    picker: { label: 'Sample Printer' },
    discovery: [{ service: '_sample._tcp' }],
    step_labels: { 'install-daemon': 'Installing the daemon' },
    changelog: 'doc/CHANGELOG.md',
  }

  const { fingerprint, ...appEntry } = buildIndex([manifest], undefined, { 'sample-printer-1.2.0-pre.b3': 'sha256:packed' }).adapters[0]
  const { kind, ...coreEntry } = adapterPackage.buildAdapterAtom(manifest, BUNDLED_ADAPTER_DOWNLOAD_URL, BUNDLED_ADAPTER_DOC_URL)

  assert.equal(fingerprint, 'sha256:packed')
  assert.equal(appEntry.download_url, BUNDLED_ADAPTER_DOWNLOAD_URL)
  assert.equal(appEntry.doc_url, BUNDLED_ADAPTER_DOC_URL)
  assert.equal(kind, 'adapter')
  assert.deepEqual(appEntry, coreEntry, 'the bundled adapter entry drifted from b3-builder core')
})

// A plugin can sit beside its own experiment build, both manifests carrying the same id. Which dir
// that id means was left to filesystem order on both sides, and the two sides read that order
// differently: the bundler packed mainsail 0.1.7 from plugins/mainsail-plugin/mainsail while
// pack-plugins.sh read the version off mainsail-bleeding-edge, decided no such .b3 had been packed,
// and deleted the one that just had been. The id belongs to the dir named for it, on both sides.
const CONTESTED_ID = 'mainsail'
const ID_OWNER_DIR = '/workspace/plugins/mainsail-plugin/mainsail'
const EXPERIMENT_DIR = '/workspace/plugins/mainsail-plugin/mainsail-bleeding-edge'

function contestedClaims(firstListed, secondListed) {
  return [
    { name: CONTESTED_ID, dir: firstListed, manifest: { name: CONTESTED_ID } },
    { name: CONTESTED_ID, dir: secondListed, manifest: { name: CONTESTED_ID } },
  ]
}

// Runs the shell's own resolver, lifted verbatim out of pack-plugins.sh so an edit to it is an edit
// to what this test asserts.
function shellResolvedDir(mapLines, wantedId) {
  const resolver = readFileSync(join(APP_REPO_DIR, 'scripts', 'pack-plugins.sh'), 'utf8')
    .match(/^plugin_src_dir\(\) \{$.*?^\}$/ms)[0]
  const mapPath = join(mkdtempSync(join(tmpdir(), 'b3d-plugin-map-')), 'plugin-map.tsv')
  writeFileSync(mapPath, mapLines.map((line) => `${line}\n`).join(''))

  return execFileSync('sh', ['-c', `PLUGIN_MAP="$1"\n${resolver}\nplugin_src_dir "$2"`, 'sh', mapPath, wantedId], {
    encoding: 'utf8',
  }).trim()
}

test('an id claimed by two source dirs resolves to the dir named for it, whatever order they are listed in', () => {
  const experimentFirst = canonicalSourcePerId(contestedClaims(EXPERIMENT_DIR, ID_OWNER_DIR))
  const ownerFirst = canonicalSourcePerId(contestedClaims(ID_OWNER_DIR, EXPERIMENT_DIR))

  assert.deepEqual(experimentFirst.map((source) => source.dir), [ID_OWNER_DIR])
  assert.deepEqual(ownerFirst.map((source) => source.dir), [ID_OWNER_DIR])
})

test('pack-plugins.sh resolves a contested id to the same dir the bundler packs', () => {
  const experimentFirst = [`${CONTESTED_ID}\t${EXPERIMENT_DIR}`, `${CONTESTED_ID}\t${ID_OWNER_DIR}`]
  const ownerFirst = [`${CONTESTED_ID}\t${ID_OWNER_DIR}`, `${CONTESTED_ID}\t${EXPERIMENT_DIR}`]

  assert.equal(shellResolvedDir(experimentFirst, CONTESTED_ID), ID_OWNER_DIR)
  assert.equal(shellResolvedDir(ownerFirst, CONTESTED_ID), ID_OWNER_DIR)
})

// Not every plugin lives in a dir named for its id (camera-hw-accel is u1-hw-camera/plugin), and an
// uncontested id must keep resolving to the only dir that claims it.
test('an id claimed by one dir not named for it still resolves to that dir', () => {
  const soleClaimDir = '/workspace/plugins/u1-hw-camera/plugin'
  const soleClaim = [{ name: 'camera-hw-accel', dir: soleClaimDir, manifest: { name: 'camera-hw-accel' } }]

  assert.deepEqual(canonicalSourcePerId(soleClaim), soleClaim)
  assert.equal(shellResolvedDir([`camera-hw-accel\t${soleClaimDir}`], 'camera-hw-accel'), soleClaimDir)
})

// A co-repo whose ROOT manifest is the collection keeps its member plugins in sub-dirs (plugins/u1-base
// holds the six base plugins). Discovery treated any dir holding a manifest as a leaf, so it stopped at
// the collection root and never saw the members, while pack-plugins.sh's flat find over manifest.json
// listed all seven: the base layer could not be packed at all, and the two sides must answer the same.
const CO_REPO_ROOT = '/workspace/plugins'
const COLLECTION_DIR = `${CO_REPO_ROOT}/u1-base`
const MEMBER_DIR = `${COLLECTION_DIR}/u1-base-toolhead`

function fakeDirent(name, kind) {
  return { name, isFile: () => kind === 'file', isDirectory: () => kind === 'dir' }
}

const CO_REPO_ENTRIES = {
  [CO_REPO_ROOT]: [fakeDirent('u1-base', 'dir')],
  [COLLECTION_DIR]: [fakeDirent('manifest.json', 'file'), fakeDirent('u1-base-toolhead', 'dir'), fakeDirent('vendor', 'dir')],
  [MEMBER_DIR]: [fakeDirent('manifest.json', 'file'), fakeDirent('files', 'dir')],
  [`${COLLECTION_DIR}/vendor`]: [fakeDirent('LICENSE', 'file')],
}

const CO_REPO_MANIFESTS = {
  [`${COLLECTION_DIR}/manifest.json`]: '{"name":"u1-base","kind":"collection"}',
  [`${MEMBER_DIR}/manifest.json`]: '{"name":"u1-base-toolhead"}',
}

async function fakeReaddir(dir) {
  return CO_REPO_ENTRIES[dir] ?? Promise.reject(new Error(`ENOENT ${dir}`))
}

async function fakeReadFile(path) {
  return CO_REPO_MANIFESTS[path] ?? Promise.reject(new Error(`ENOENT ${path}`))
}

test('discovery descends past a collection manifest so a co-repo\'s member plugins are found', async () => {
  const found = await findManifestDirs(fakeReadFile, fakeReaddir, join, CO_REPO_ROOT, 4)

  assert.deepEqual(found.sort(), [COLLECTION_DIR, MEMBER_DIR])
})

test('discovery still stops at a plugin manifest, so a payload manifest is never a source', async () => {
  const found = await findManifestDirs(fakeReadFile, fakeReaddir, join, COLLECTION_DIR, 4)

  assert.deepEqual(found.sort(), [COLLECTION_DIR, MEMBER_DIR])
})

// The bundle list is a claim, not a wish: an id that resolves to no source dir refuses the build
// (variantSource's missing-dir refusal, extended to the id list), never exits 0 with the plugin
// quietly missing - a silent shrink the next golden refresh would write back as the correct claim.
test('a bundle-list id with no matching source refuses the build instead of packing without it', { ...NEEDS_PLUGIN_SOURCES }, async () => {
  const curation = goldenDevCuration()
  const outputDir = makeScratchOutputDir('app-bundle-ghost-')

  await assert.rejects(
    buildBundle({ sourceRoot: APP_REPO_DIR, outputDir, channel: 'dev', devCuration: { ...curation, bundle: [...curation.bundle, 'ghost-plugin'] } }),
    /names ghost-plugin, which match no plugin source/,
  )
})

// Runs the shell's own two prunes in the order the script runs them, lifted verbatim out of
// pack-plugins.sh, over a scratch dist dir: other versions of what was just packed, then every package
// no kept id names.
function shellFunction(script, functionName) {
  return script.match(new RegExp(`^${functionName}\\(\\) \\{$.*?^\\}$`, 'ms'))[0]
}

function packagesLeftAfterPrune(packageFiles, keptIds, packedVersions = []) {
  const script = readFileSync(join(APP_REPO_DIR, 'scripts', 'pack-plugins.sh'), 'utf8')
  const prunes = ['prune_old_versions', 'names_kept_package', 'prune_unkept_packages'].map((functionName) => shellFunction(script, functionName))
  const distDir = makeScratchOutputDir('b3d-prune-dist-')
  const listsDir = makeScratchOutputDir('b3d-prune-lists-')
  const keepPath = join(listsDir, 'keep.txt')
  const packedPath = join(listsDir, 'packed-versions.tsv')
  packageFiles.forEach((packageFile) => writeFileSync(join(distDir, packageFile), ''))
  writeFileSync(keepPath, keptIds.map((keptId) => `${keptId}\n`).join(''))
  writeFileSync(packedPath, packedVersions.map(([name, version]) => `${name}\t${version}\n`).join(''))
  const pruneOldVersions = 'cut -f1 "$PACKED_VERSIONS" | sort -u | while read -r name; do prune_old_versions "$name"; done'
  execFileSync('sh', ['-c', `DIST_DIR="$1"\nPACKED_VERSIONS="$3"\n${prunes.join('\n')}\n${pruneOldVersions}\nprune_unkept_packages "$2"`, 'sh', distDir, keepPath, packedPath])

  return readdirSync(distDir).sort()
}

// The jinni packages left the bundle, so discovery no longer finds them, and a dist dir packed before
// kept their .b3 for electron-builder to ship.
test('pack-plugins.sh drops a package no kept id names, discovered or not', () => {
  const left = packagesLeftAfterPrune(
    ['bespok3d-daemon-0.14.0.b3', 'snapmaker-u1-0.1.0.b3', 'bespok3d-jinni-snapmaker-u1-0.3.0.b3', 'force-bed-mesh-adaptive-1.0.0.b3'],
    ['bespok3d-daemon', 'force-bed-mesh', 'snapmaker-u1'],
  )

  assert.deepEqual(left, ['bespok3d-daemon-0.14.0.b3', 'snapmaker-u1-0.1.0.b3'])
})

// A kept id keeps every version of its name, so the bundled floor would ship two adapters if the
// version prune did not drop the one packed by an earlier run.
test('pack-plugins.sh ships only the adapter version it just packed', () => {
  const left = packagesLeftAfterPrune(
    ['snapmaker-u1-0.0.9.b3', 'snapmaker-u1-0.1.0.b3'],
    ['snapmaker-u1'],
    [['snapmaker-u1', '0.1.0']],
  )

  assert.deepEqual(left, ['snapmaker-u1-0.1.0.b3'])
})

// The adapters repo stages only the adapter folders it is named, and refuses a call naming none. The
// pack once called it with no names, so predev's pack failed, `|| true` hid it, and the dev app kept a
// stale bundle. A fake adapters repo stands in: its stage script records the folders it was named.
function adapterFoldersStaged(adapterFolders) {
  const script = readFileSync(join(APP_REPO_DIR, 'scripts', 'pack-plugins.sh'), 'utf8')
  const staging = ['install_adapter_toolchain', 'stage_adapters'].map((functionName) => shellFunction(script, functionName))
  const adaptersRepoDir = makeScratchOutputDir('b3d-fake-adapters-')
  const stagedPath = join(adaptersRepoDir, 'staged.txt')
  mkdirSync(join(adaptersRepoDir, 'scripts'))
  adapterFolders.forEach((adapterFolder) => mkdirSync(join(adaptersRepoDir, adapterFolder, 'node_modules'), { recursive: true }))
  writeFileSync(join(adaptersRepoDir, 'scripts', 'adapter-dirs.mjs'), `console.log(${JSON.stringify(adapterFolders.join('\n'))})\n`)
  writeFileSync(join(adaptersRepoDir, 'scripts', 'stage-package.sh'), `[ "$#" -gt 0 ] || exit 1\nprintf '%s\\n' "$@" > "$STAGED_PATH"\n`)
  execFileSync('sh', ['-c', `ADAPTERS_REPO_DIR="$1"\nADAPTER_DIRS_SCRIPT="$1/scripts/adapter-dirs.mjs"\nADAPTERS_STAGE_SCRIPT="$1/scripts/stage-package.sh"\n${staging.join('\n')}\nstage_adapters`, 'sh', adaptersRepoDir], { env: { ...process.env, STAGED_PATH: stagedPath } })

  return readFileSync(stagedPath, 'utf8').split('\n').filter(Boolean)
}

test('pack-plugins.sh names every adapter folder to the adapters stage script', () => {
  assert.deepEqual(adapterFoldersStaged(['other-printer', 'snapmaker-u1']), ['other-printer', 'snapmaker-u1'])
})
