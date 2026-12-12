// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The monorepo golden fixture, and the ONE way it is produced. `npm run golden:refresh` and the rails
// under scripts/test/ both come through here, so the file a rail compares against is by construction
// the file the refresh command writes: neither can drift from the other.
//
// Why THIS golden is refreshable and b3-builder's equivalence golden is not: b3-builder's is real
// output captured from the legacy publishing scripts before they were deleted, so the capture tool no
// longer exists and a regenerated fixture could not make the claim that rail makes. This one snapshots
// the manifests the plugin repos carry at the commits pinned-sources.json names, and those commits can
// always be fetched again, so moving a pin is answered by regenerating the fixture and never by
// hand-editing it.

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { buildBundle } from './app-bundle.mjs'
import { SIGNING_KEY_VAR } from './bundle-signing.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))

export const APP_REPO_DIR = dirname(HERE)
export const WORKSPACE_DIR = dirname(APP_REPO_DIR)
export const B3_BUILDER_DIR = join(APP_REPO_DIR, 'node_modules', '@bespok3d', 'builder')
export const GOLDEN_DIR = join(HERE, 'test', 'golden', 'monorepo')
export const GOLDEN_INDEX_PATH = join(GOLDEN_DIR, 'index.json')
export const GOLDEN_ARCHIVES_PATH = join(GOLDEN_DIR, 'packed-archives.json')

// Which plugins the golden describes. It is a fixture, NOT scripts/bundle.dev.json: that file is a
// developer's own scratch curation of what their local dev build packs, so a rail that read it would
// go red the moment someone trimmed their own list. The two happen to have the same shape and started
// from the same contents; they are free to diverge from here.
export function goldenDevCuration() {
  return JSON.parse(readFileSync(join(GOLDEN_DIR, 'bundled-plugins.json'), 'utf8'))
}

// Named once so the failing rail, the refresh script and the contributor guides all quote the same
// string: a fix instruction that has drifted from the command that exists is worse than none.
export const REFRESH_COMMAND = 'npm run golden:refresh'

// The golden pins an UNSIGNED build. A signed build derives its publisher from whichever key the shell
// happens to carry, so without this a refresh (or a rail) run from a publishing shell would rewrite the
// fixture for that one key, and the next run from any other shell would disagree with it.
// pinnedWorkspaceDir is a committed-only workspace from materializePinnedWorkspace: its plugins carry
// no baked payloads (a bake needs Docker), so each declared payload is stood in for.
export async function buildGoldenBundle(outputDir, pinnedWorkspaceDir) {
  const shellSigningKey = process.env[SIGNING_KEY_VAR]
  delete process.env[SIGNING_KEY_VAR]
  try {
    return await buildBundle({
      sourceRoot: APP_REPO_DIR,
      workspaceRoot: pinnedWorkspaceDir,
      outputDir,
      channel: 'dev',
      devCuration: goldenDevCuration(),
      standInUnbakedPayloads: true,
    })
  } finally {
    if (shellSigningKey !== undefined) process.env[SIGNING_KEY_VAR] = shellSigningKey
  }
}

// A package fingerprint is a hash of the package's files AS THEY SIT ON DISK. The pinned trees are the
// same everywhere, but the staged daemon carries the Python packages pip installed for it, whose bytes
// change with pip's own version and wheel builds, so the fixture holds a placeholder in its place: a
// rail that pinned the real hash would go red on whichever machine resolved a different wheel. The
// -dev.N build number needs no placeholder: every golden build
// starts from an empty output dir, so each number is handed out fresh and the same every run.
const PACKAGE_FINGERPRINT = /"fingerprint":"[0-9a-f]{64}"/g
const PACKAGE_FINGERPRINT_PLACEHOLDER = '"fingerprint":"working-copy"'

export function withoutWorkingCopyHashes(index) {
  const indexText = JSON.stringify(index).replace(PACKAGE_FINGERPRINT, PACKAGE_FINGERPRINT_PLACEHOLDER)

  return JSON.parse(indexText)
}

// The bytes the fixture holds, from the index a build produced. buildBundle writes the bundled index
// this way too, so the fixture is the same text an actual offline bundle ships, working-copy hashes aside.
export function goldenIndexText(index) {
  return `${JSON.stringify(withoutWorkingCopyHashes(index), null, 2)}\n`
}

export function readGoldenIndexText() {
  return readFileSync(GOLDEN_INDEX_PATH, 'utf8')
}

export function readGoldenIndex() {
  return JSON.parse(readGoldenIndexText())
}

// `<name>-<semver>.b3` minus the version: the archive's identity, which the golden can pin without
// pinning whatever version a plugin repo released this week.
export function packageStem(filename) {
  return filename.replace(/-\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?\.b3$/, '')
}

// The archives a golden build packs, by identity. One id can appear twice: a stable atom and its
// dev-only channel variant are two archives under one name.
export function packedArchiveStems(packages) {
  return packages.map((packed) => packageStem(packed.filename)).sort()
}

export function readGoldenArchives() {
  return JSON.parse(readFileSync(GOLDEN_ARCHIVES_PATH, 'utf8')).archives
}

export function writeGoldenArchives(packages) {
  writeFileSync(GOLDEN_ARCHIVES_PATH, `${JSON.stringify({ archives: packedArchiveStems(packages) }, null, 2)}\n`)
}

export function writeGoldenIndex(index) {
  writeFileSync(GOLDEN_INDEX_PATH, goldenIndexText(index))
}
