// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The shared contract and the shared gate detectors have one source: their npm release. A path into
// a sibling lib_bespok3d checkout would build the app from whatever that checkout holds, which is not
// what the version in package.json names, and would fail on any machine without the sibling.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join, dirname, relative, extname } from 'node:path'
import { fileURLToPath } from 'node:url'

const repository = join(dirname(fileURLToPath(import.meta.url)), '../..')
const THIS_TEST = fileURLToPath(import.meta.url)
const CODE_AND_CONFIG = new Set([
  '.ts',
  '.tsx',
  '.mts',
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.sh',
  '.yml',
  '.yaml',
])
const SIBLING_LIBRARY = /lib_bespok3d/
const EXACT_VERSION = /^\d+\.\d+\.\d+$/
const SHARED_PACKAGES = ['@bespok3d/contract', '@bespok3d/tooling']

// Tracked and new files only: git-ignored build output can hold stale copies of older configs.
function codeAndConfigFiles() {
  const listing = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    cwd: repository,
    encoding: 'utf8',
  })

  return listing
    .split('\n')
    .filter((relativePath) => CODE_AND_CONFIG.has(extname(relativePath)))
    .map((relativePath) => join(repository, relativePath))
    .filter((filePath) => existsSync(filePath))
}

function reachesSiblingLibrary(filePath) {
  return filePath !== THIS_TEST && SIBLING_LIBRARY.test(readFileSync(filePath, 'utf8'))
}

test('no code or config reaches into a sibling lib_bespok3d checkout', () => {
  const reachingFiles = codeAndConfigFiles()
    .filter(reachesSiblingLibrary)
    .map((filePath) => relative(repository, filePath))

  assert.deepEqual(reachingFiles, [])
})

// electron-vite bundles devDependencies and leaves dependencies outside the bundle. The sandbox
// preload can require only electron, so the contract it imports must be bundled in.
test('the shared packages are exact devDependencies, so every bundle carries the contract', () => {
  const manifest = JSON.parse(readFileSync(join(repository, 'package.json'), 'utf8'))

  SHARED_PACKAGES.forEach((packageName) => {
    assert.match(manifest.devDependencies?.[packageName] ?? '', EXACT_VERSION, packageName)
    assert.equal(manifest.dependencies?.[packageName], undefined, packageName)
  })
})

test('the adapter SDK resolves from the installed contract package', () => {
  const sdkPath = fileURLToPath(import.meta.resolve('@bespok3d/contract/adapter-sdk'))

  assert.equal(
    relative(repository, sdkPath),
    join('node_modules', '@bespok3d', 'contract', 'dist', 'adapter-sdk', 'index.js')
  )
})
