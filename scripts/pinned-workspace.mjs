// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A workspace laid out like the real one (plugins/, daemon/, adapters/, main-index/), holding every repo of
// pinned-sources.json at its pinned commit. The bundle is built from it, so the plugins a release
// ships are the plugins the app's tests read: the pins are the one place both come from, and nothing
// has to be remembered to keep them together.
//
// The daemon and the adapters are staged inside it by their own staging scripts, as they are in their
// own repos, because neither repo holds its package in the shape it ships.
//
//   node scripts/pinned-workspace.mjs   prints the dir of a release workspace (baked payloads laid
//                                        over from the sibling clones, packages staged)

import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, posix } from 'node:path'
import { fileURLToPath } from 'node:url'

import { extractPinnedTree, listPinnedFiles, pinnedSource, writePinnedTree } from '@bespok3d/tooling/pinned-source.mjs'

const APP_REPO_DIR = dirname(dirname(fileURLToPath(import.meta.url)))
export const PINS_FILE = join(APP_REPO_DIR, 'pinned-sources.json')
const DAEMON_PIN = 'daemon'
const ADAPTERS_PIN = 'adapters'
const ADAPTER_MANIFEST = /^([^/]+)\/manifest\.json$/
// The same untracked files/ payloads tooling's extractPinnedTree lays over the pinned tree.
const BAKED_PAYLOAD_PATHSPEC = ':(glob)*/files/**'

const SIBLING_PREFIX = '../'

// A pin's sibling path is written from the app repo ("../plugins/x"), so its place in the workspace
// is that path with the leading "../" taken off.
export function workspacePlaceOf(siblingPath) {
  const normalizedPath = posix.normalize(siblingPath)
  const place = normalizedPath.slice(SIBLING_PREFIX.length)
  if (!normalizedPath.startsWith(SIBLING_PREFIX) || place === '' || place.startsWith('..')) {
    throw new Error(`${siblingPath} is not a sibling of the app repo, so it has no place in the workspace`)
  }

  return place
}

function readPins() {
  return JSON.parse(readFileSync(PINS_FILE, 'utf8'))
}

function placeCommittedTree(source, treeDir) {
  mkdirSync(treeDir, { recursive: true })
  writePinnedTree(source, treeDir)
}

function gitOutputIn(cloneDir, gitArgs) {
  return execFileSync('git', ['-C', cloneDir, ...gitArgs], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
}

function holdsBakedPayloads(cloneDir) {
  return gitOutputIn(cloneDir, ['ls-files', '--others', '--', BAKED_PAYLOAD_PATHSPEC]).trim() !== ''
}

// A clone's bakes were made from the commit it has checked out, so they only belong to the pin when
// that commit is the pin: otherwise the release would pair one commit's sources with another's payloads.
export function assertBakesFromPin(source) {
  if (!holdsBakedPayloads(source.cloneDir)) return
  const checkedOutCommit = gitOutputIn(source.cloneDir, ['rev-parse', 'HEAD']).trim()
  if (checkedOutCommit === source.commit) return
  throw new Error(`${source.cloneDir} holds payloads baked at ${checkedOutCommit}, not at the pinned ${source.commit}: move the pin, or check out the pin and bake again`)
}

function placeBakedTree(source, treeDir) {
  assertBakesFromPin(source)
  mkdirSync(dirname(treeDir), { recursive: true })
  renameSync(extractPinnedTree(source), treeDir)
}

function placePinnedRepo(workspaceDir, pinName, pin, withBakedPayloads) {
  const source = pinnedSource(PINS_FILE, pinName)
  const treeDir = join(workspaceDir, workspacePlaceOf(pin.sibling))
  if (withBakedPayloads) placeBakedTree(source, treeDir)
  else placeCommittedTree(source, treeDir)
}

function runIn(workingDir, command, commandArgs) {
  execFileSync(command, commandArgs, { cwd: workingDir, stdio: ['ignore', 'ignore', 'inherit'] })
}

// The daemon's staging script copies the shared Python packages out of the daemon's own .venv, which
// its gate builds from requirements.txt; this builds it the same way.
function stageDaemon(workspaceDir, pins) {
  const daemonDir = join(workspaceDir, workspacePlaceOf(pins[DAEMON_PIN].sibling))
  runIn(daemonDir, 'python3', ['-m', 'venv', '.venv'])
  runIn(daemonDir, join('.venv', 'bin', 'python'), ['-m', 'pip', 'install', '--quiet', '--disable-pip-version-check', '-r', 'requirements.txt'])
  runIn(daemonDir, 'sh', ['scripts/stage-package.sh'])
}

// An adapter is a top-level folder carrying a manifest.json; the adapters repo stages the ones it is named.
export function adapterFoldersAt(pinnedPaths) {
  return pinnedPaths.map((pinnedPath) => ADAPTER_MANIFEST.exec(pinnedPath)?.[1]).filter(Boolean)
}

function stageAdapters(workspaceDir, pins) {
  const adaptersDir = join(workspaceDir, workspacePlaceOf(pins[ADAPTERS_PIN].sibling))
  const adapterFolders = adapterFoldersAt(listPinnedFiles(pinnedSource(PINS_FILE, ADAPTERS_PIN)))
  adapterFolders.forEach((adapterFolder) => runIn(join(adaptersDir, adapterFolder), 'npm', ['ci', '--no-audit', '--no-fund', '--loglevel=error']))
  runIn(adaptersDir, 'sh', ['scripts/stage-package.sh', ...adapterFolders])
}

// withBakedPayloads lays each sibling clone's baked payloads over its pinned tree (a release, which
// must ship them); without it the tree is the commit alone, the same on every machine (the tests).
// The caller removes the returned dir with removePinnedWorkspace.
export function materializePinnedWorkspace({ withBakedPayloads }) {
  const pins = readPins()
  const workspaceDir = mkdtempSync(join(tmpdir(), 'b3-pinned-workspace-'))
  try {
    Object.entries(pins).forEach(([pinName, pin]) => placePinnedRepo(workspaceDir, pinName, pin, withBakedPayloads))
    stageDaemon(workspaceDir, pins)
    stageAdapters(workspaceDir, pins)
  } catch (error) {
    removePinnedWorkspace(workspaceDir)
    throw error
  }

  return workspaceDir
}

export function removePinnedWorkspace(workspaceDir) {
  rmSync(workspaceDir, { recursive: true, force: true })
}

if (process.argv[1] && process.argv[1].endsWith('pinned-workspace.mjs')) {
  process.stdout.write(`${materializePinnedWorkspace({ withBakedPayloads: true })}\n`)
}
