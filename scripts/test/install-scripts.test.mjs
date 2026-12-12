// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Since 42.0 Electron has no install script at all: its binary comes from the `install-electron`
// command, and electron-vite only reads the path that command writes. So a clean `npm ci` left no
// Electron and the dev app could not start, while an `allowScripts` entry pinned to an old Electron
// version suggested otherwise. npm runs a dependency's install script that `allowScripts` does not
// name with only a notice, skips one set to false, and with strict-allow-scripts stops the install on
// one nobody decided on. These tests prove the install fetches Electron itself, that every dependency
// with an install script is allowed or denied by name (a version pin goes stale on the next bump), and
// that npm stops on any script nobody has decided on. The app's own
// entry in the lockfile is marked as having an install script too (its postinstall), but npm never
// asks allowScripts about the project itself, so only the dependencies under node_modules count.
// The npm floor in engines only warns on its own, so .npmrc also sets engine-strict: an older npm
// ignores allowScripts, and would run every script.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const PACKAGE = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'))
const LOCKFILE = JSON.parse(readFileSync(join(REPO_ROOT, 'package-lock.json'), 'utf8'))
const ELECTRON_DIR = join(REPO_ROOT, 'node_modules', 'electron')
const NODE_MODULES_SEGMENT = 'node_modules/'
// npm 11.16 first read allowScripts. 11.17 and 11.18 made prune, dedupe, link and bundled
// dependencies obey it too, so an older npm can still run a script the list never allowed.
const NPM_FLOOR = '>=11.18.0'

function packageNameFromLockPath(lockPath) {
  return lockPath.slice(lockPath.lastIndexOf(NODE_MODULES_SEGMENT) + NODE_MODULES_SEGMENT.length)
}

function packagesWithInstallScripts() {
  const lockedDependencies = Object.entries(LOCKFILE.packages).filter(([lockPath]) => lockPath.includes(NODE_MODULES_SEGMENT))
  const scriptedPackages = lockedDependencies.filter(([, lockedPackage]) => lockedPackage.hasInstallScript)
  return [...new Set(scriptedPackages.map(([lockPath]) => packageNameFromLockPath(lockPath)))]
}

test('installing the app fetches the Electron binary', () => {
  assert.equal(PACKAGE.scripts.postinstall, 'install-electron')
})

test('npm fails the install on a dependency install script nobody allowed or denied', () => {
  const npmSettings = readFileSync(join(REPO_ROOT, '.npmrc'), 'utf8')
  assert.match(npmSettings, /^strict-allow-scripts=true$/m)
})

test('npm refuses to install the app with an npm below the floor', () => {
  const npmSettings = readFileSync(join(REPO_ROOT, '.npmrc'), 'utf8')
  assert.match(npmSettings, /^engine-strict=true$/m)
})

test('the app requires an npm that enforces the install-script list', () => {
  assert.equal(PACKAGE.engines?.npm, NPM_FLOOR)
})

test('every install-script entry is a plain yes or no, which is all npm takes as a decision', () => {
  const undecidedEntries = Object.entries(PACKAGE.allowScripts).filter(([, decision]) => typeof decision !== 'boolean')
  assert.deepEqual(undecidedEntries, [])
})

test('every install-script entry names a package, never a version', () => {
  const versionPinnedEntries = Object.keys(PACKAGE.allowScripts).filter((entry) => entry.lastIndexOf('@') > 0)
  assert.deepEqual(versionPinnedEntries, [])
})

test('every locked dependency with an install script is allowed or denied', () => {
  const undecidedPackages = packagesWithInstallScripts().filter((name) => !(name in PACKAGE.allowScripts))
  assert.deepEqual(undecidedPackages, [])
})

test('the installed Electron has its binary', { skip: !existsSync(ELECTRON_DIR) && 'no node_modules' }, () => {
  const binaryPathFile = join(ELECTRON_DIR, 'path.txt')
  assert.ok(existsSync(binaryPathFile), 'Electron was installed without its binary: run npm ci')
  const binaryPath = readFileSync(binaryPathFile, 'utf8')
  assert.ok(existsSync(join(ELECTRON_DIR, 'dist', binaryPath)), `missing Electron binary dist/${binaryPath}`)
})
