// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The installed @bespok3d/builder package, as the bundle rails need it. They build a REAL bundle
// through app-bundle.mjs, which imports the builder core, and each writes a scratch output dir worth
// ~60MB of packages. One home for that, so a change to how the builder is reached cannot land in one
// rail and leave the other stale.
//
// The paths themselves live in ../monorepo-golden.mjs, because the golden refresh command needs the
// same ones and is not a test: defining them here would drag node:test into a plain script. They are
// re-exported so a rail keeps one import for its builder needs.

import { mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { after } from 'node:test'

import { APP_REPO_DIR, B3_BUILDER_DIR, WORKSPACE_DIR } from '../monorepo-golden.mjs'
import { materializePinnedWorkspace, removePinnedWorkspace } from '../pinned-workspace.mjs'

export { APP_REPO_DIR, WORKSPACE_DIR }

// A rail's zip reader and openpgp are resolved from the builder package's own location, so they are
// always the copies the builder itself packs and signs with.
export function builderDependency(packageName) {
  return createRequire(join(B3_BUILDER_DIR, 'package.json'))(packageName)
}

export function builderCore() {
  return import('@bespok3d/builder')
}

// The core barrel does not export the adapter entry builder, so the adapter drift rail reaches its
// compiled module directly.
export function builderAdapterPackage() {
  return import(pathToFileURL(join(B3_BUILDER_DIR, 'dist', 'core', 'build', 'adapter-package.js')).href)
}

// A bundled build writes ~60MB of packages per output dir, so a rail deletes the ones it created rather
// than leaving them in the system temp dir once per check.sh run.
const scratchOutputDirs = []

after(function removeScratchOutputDirs() {
  scratchOutputDirs.forEach((outputDir) => rmSync(outputDir, { recursive: true, force: true }))
})

export function makeScratchOutputDir(namePrefix) {
  const outputDir = mkdtempSync(join(tmpdir(), namePrefix))
  scratchOutputDirs.push(outputDir)

  return outputDir
}

// The rails build from the commits pinned-sources.json names, the same ones a release ships, so they
// run the same in a bare clone of this repo as inside the workspace. Laying the pins out clones every
// pinned repo and stages the daemon and the adapters, so a test file does it once, on first use.
const pinnedWorkspaceRun = { dir: null }

after(function removePinnedWorkspaceDir() {
  if (pinnedWorkspaceRun.dir) removePinnedWorkspace(pinnedWorkspaceRun.dir)
})

export function pinnedWorkspace() {
  pinnedWorkspaceRun.dir ??= materializePinnedWorkspace({ withBakedPayloads: false })

  return pinnedWorkspaceRun.dir
}

// A shell function lifted verbatim out of a script, so an edit to the script is an edit to what the
// rail asserts.
export function shellFunction(script, functionName) {
  return script.match(new RegExp(`^${functionName}\\(\\) \\{$.*?^\\}$`, 'ms'))[0]
}
