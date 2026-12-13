// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The bundle is built from the workspace it is told about: a release from the commits
// pinned-sources.json names, anything else from the sibling repos. These rails hold each piece of
// that choice: where a pin lands in the workspace, which adapters get staged, which workspace
// pack-plugins.sh picks and hands to the bundler, and that the bundler reads the publisher key from
// that same workspace. The CI gate sets up the tools the workspace is staged with.
//
// Run with: node --test scripts/test/pinned-workspace.test.mjs

import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import * as fsPromises from 'node:fs/promises'
import * as path from 'node:path'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { REGISTRY_PUBLISHER, buildBundle, devStampEntries } from '../app-bundle.mjs'
import { listPublisher } from '../bundle-signing.mjs'
import { adapterFoldersAt, assertBakesFromPin, workspacePlaceOf } from '../pinned-workspace.mjs'
import { APP_REPO_DIR, makeScratchOutputDir, shellFunction } from './builder-checkout.mjs'

const PACK_SCRIPT = readFileSync(join(APP_REPO_DIR, 'scripts', 'pack-plugins.sh'), 'utf8')
const PINNED_WORKSPACE_STUB_DIR = '/pinned/workspace'

const GATE_WORKFLOW_STEP_LINES = readFileSync(join(APP_REPO_DIR, '.github', 'workflows', 'pr-gate.yml'), 'utf8')
  .split('\n')
  .map((line) => (line.trimStart().startsWith('#') ? '' : line))
const CHECK_SCRIPT = readFileSync(join(APP_REPO_DIR, 'scripts', 'check.sh'), 'utf8')

function gateWorkflowLineOf(stepPattern) {
  const lineIndex = GATE_WORKFLOW_STEP_LINES.findIndex((line) => stepPattern.test(line))
  assert.notEqual(lineIndex, -1, `pr-gate.yml has no step matching ${stepPattern}`)

  return lineIndex
}

function shellFunctions(functionNames) {
  return functionNames.map((functionName) => shellFunction(PACK_SCRIPT, functionName)).join('\n')
}

// The environment the shell sees, without whatever npm lifecycle the gate itself runs under, so the
// release choice is the one the rail asks for.
function shellEnvironment(extraVariables) {
  const { npm_lifecycle_event: _ignored, B3D_RELEASE: _ignoredToo, ...inherited } = process.env

  return { ...inherited, ...extraVariables }
}

test('a pin lands in the workspace at its path beside the app repo', () => {
  assert.equal(workspacePlaceOf('../plugins/u1-base'), 'plugins/u1-base')
  assert.equal(workspacePlaceOf('../daemon'), 'daemon')
})

test('a pin that is not beside the app repo has no place in the workspace', () => {
  const misplaced = ['plugins/u1-base', '../', '../../elsewhere', '/absolute/daemon', '../plugins/../../escape']

  misplaced.forEach((siblingPath) => assert.throws(() => workspacePlaceOf(siblingPath), /not a sibling of the app repo/, siblingPath))
})

test('only a top-level folder carrying a manifest is staged as an adapter', () => {
  const pinnedPaths = ['snapmaker-u1/manifest.json', 'snapmaker-u1/client/manifest.json', 'manifest.json', 'scripts/stage-package.sh']

  assert.deepEqual(adapterFoldersAt(pinnedPaths), ['snapmaker-u1'])
})

test('a build refuses stand-in payloads unless it is given a workspace to throw away', async () => {
  await assert.rejects(
    buildBundle({ sourceRoot: APP_REPO_DIR, outputDir: makeScratchOutputDir('stand-in-refusal-'), channel: 'dev', standInUnbakedPayloads: true }),
    /pass workspaceRoot/,
  )
})

test('a build refuses stand-in payloads in the sibling repos beside the app repo', async () => {
  const siblingRoot = dirname(APP_REPO_DIR)

  await assert.rejects(
    buildBundle({ sourceRoot: APP_REPO_DIR, workspaceRoot: siblingRoot, outputDir: makeScratchOutputDir('sibling-stand-in-refusal-'), channel: 'dev', standInUnbakedPayloads: true }),
    /never into the sibling repos/,
  )
})

function gitIn(cloneDir, gitArgs) {
  return execFileSync('git', ['-C', cloneDir, ...gitArgs], { encoding: 'utf8' }).trim()
}

function commitRecipe(cloneDir, recipe) {
  writeFileSync(join(cloneDir, 'plugin', 'recipe.txt'), recipe)
  gitIn(cloneDir, ['add', '.'])
  gitIn(cloneDir, ['-c', 'user.name=rail', '-c', 'user.email=rail@example.invalid', 'commit', '-q', '-m', recipe])

  return gitIn(cloneDir, ['rev-parse', 'HEAD'])
}

// A plugin clone with two commits: the first is the pin, the second is checked out.
function cloneMovedPastItsPin() {
  const cloneDir = makeScratchOutputDir('moved-clone-')
  mkdirSync(join(cloneDir, 'plugin'))
  gitIn(cloneDir, ['init', '-q'])
  const pinnedCommit = commitRecipe(cloneDir, 'pinned recipe')
  const checkedOutCommit = commitRecipe(cloneDir, 'newer recipe')

  return { cloneDir, pinnedCommit, checkedOutCommit }
}

function bakePayloadInto(cloneDir) {
  mkdirSync(join(cloneDir, 'plugin', 'files'))
  writeFileSync(join(cloneDir, 'plugin', 'files', 'payload.bin'), 'baked from the newer recipe')
}

test('a release refuses payloads baked at a commit other than the pin', () => {
  const { cloneDir, pinnedCommit } = cloneMovedPastItsPin()
  bakePayloadInto(cloneDir)

  assert.throws(() => assertBakesFromPin({ cloneDir, commit: pinnedCommit }), /baked at .* not at the pinned/)
})

test('a release takes payloads baked at the pin, and a clone with no bakes at any commit', () => {
  const unbaked = cloneMovedPastItsPin()
  assertBakesFromPin({ cloneDir: unbaked.cloneDir, commit: unbaked.pinnedCommit })

  const baked = cloneMovedPastItsPin()
  bakePayloadInto(baked.cloneDir)
  assertBakesFromPin({ cloneDir: baked.cloneDir, commit: baked.checkedOutCommit })
})

function stampingBuilder() {
  return { builderVersion: () => 'builder version', pluginFingerprint: (pluginDir) => `fingerprint of ${pluginDir}` }
}

function counterKeysFrom(workspaceDir) {
  const stampable = [{ dir: join(workspaceDir, 'plugins', 'u1-base'), name: 'u1-base', manifest: { version: '1.2.3' } }]

  return devStampEntries(stampingBuilder(), workspaceDir, path, stampable).map((entry) => entry.key)
}

test('a dev build number keeps its counter key wherever the workspace is', () => {
  assert.deepEqual(counterKeysFrom('/tmp/b3-pinned-workspace-first'), ['../plugins/u1-base'])
  assert.deepEqual(counterKeysFrom('/tmp/b3-pinned-workspace-second'), ['../plugins/u1-base'])
})

function fingerprintingBuilder() {
  return { publicKeyFingerprint: async (armoredKey) => `fingerprint of ${armoredKey}` }
}

test('an unsigned build reads the list key of the workspace it is built from', async () => {
  const workspaceDir = makeScratchOutputDir('list-key-workspace-')
  mkdirSync(join(workspaceDir, 'main-index', 'keys'), { recursive: true })
  writeFileSync(join(workspaceDir, 'main-index', 'keys', 'bespok3d-list.pub.asc'), 'workspace list key')

  const publisher = await listPublisher(fsPromises, join, workspaceDir, fingerprintingBuilder(), REGISTRY_PUBLISHER, undefined)

  assert.equal(publisher, 'fingerprint of workspace list key')
})

test('an unsigned build from a workspace without main-index keeps the placeholder', async () => {
  const workspaceDir = makeScratchOutputDir('keyless-workspace-')

  const publisher = await listPublisher(fsPromises, join, workspaceDir, fingerprintingBuilder(), REGISTRY_PUBLISHER, undefined)

  assert.equal(publisher, REGISTRY_PUBLISHER)
})

// A stub stands in for pinned-workspace.mjs, so the rail asserts the choice and not a clone of every pin.
function chosenWorkspace(extraVariables) {
  const scriptDir = makeScratchOutputDir('pack-script-dir-')
  writeFileSync(join(scriptDir, 'pinned-workspace.mjs'), `process.stdout.write('${PINNED_WORKSPACE_STUB_DIR}\\n')\n`)
  const repoDir = join(makeScratchOutputDir('pack-workspace-'), 'app')
  mkdirSync(repoDir)
  const functions = shellFunctions(['release_mode', 'workspace_dir'])

  const chosen = execFileSync('sh', ['-c', `SCRIPT_DIR="$1"\nREPO_DIR="$2"\n${functions}\nworkspace_dir`, 'sh', scriptDir, repoDir], {
    encoding: 'utf8',
    env: shellEnvironment(extraVariables),
  }).trim()

  return { chosen, siblingsDir: dirname(repoDir) }
}

test('pack-plugins.sh builds a release from the pinned workspace', () => {
  assert.equal(chosenWorkspace({ B3D_RELEASE: '1' }).chosen, PINNED_WORKSPACE_STUB_DIR)
  assert.equal(chosenWorkspace({ npm_lifecycle_event: 'prebuild' }).chosen, PINNED_WORKSPACE_STUB_DIR)
})

test('pack-plugins.sh builds a dev bundle from the sibling repos', () => {
  const { chosen, siblingsDir } = chosenWorkspace({})

  assert.equal(chosen, siblingsDir)
})

test('pack-plugins.sh stages every adapter folder the adapters repo carries', () => {
  const adaptersDir = makeScratchOutputDir('pack-adapters-')
  ;['snapmaker-u1', 'second-printer', 'scripts'].forEach((folder) => mkdirSync(join(adaptersDir, folder)))
  writeFileSync(join(adaptersDir, 'snapmaker-u1', 'manifest.json'), '{}')
  writeFileSync(join(adaptersDir, 'second-printer', 'manifest.json'), '{}')

  const folders = execFileSync('sh', ['-c', `ADAPTERS_DIR="$1"\n${shellFunctions(['adapter_folders'])}\nadapter_folders`, 'sh', adaptersDir], {
    encoding: 'utf8',
  })

  assert.deepEqual(folders.trim().split('\n'), ['second-printer', 'snapmaker-u1'])
})

// The bundler is a stub that writes its own arguments, so the rail reads exactly what the shell passed.
test('pack-plugins.sh hands the bundler the workspace it chose', () => {
  const scriptDir = makeScratchOutputDir('pack-core-dir-')
  const argumentsPath = join(scriptDir, 'arguments.json')
  const recordArguments = `writeFileSync(${JSON.stringify(argumentsPath)}, JSON.stringify(process.argv.slice(2)))`
  writeFileSync(join(scriptDir, 'app-bundle.mjs'), `import { writeFileSync } from 'node:fs'\n${recordArguments}\n`)
  const shellVariables = `SCRIPT_DIR="$1"\nREPO_DIR=/repo\nWORKSPACE_DIR=/chosen/workspace\nDIST_DIR=/dist`

  execFileSync('sh', ['-c', `${shellVariables}\n${shellFunctions(['build_core'])}\nbuild_core dev`, 'sh', scriptDir])

  const passed = JSON.parse(readFileSync(argumentsPath, 'utf8'))
  assert.equal(passed[passed.indexOf('--workspace') + 1], '/chosen/workspace')
})

// The gate builds the pinned workspace, which stages the daemon with python3 -m venv and pip and the
// adapters with npm ci; a runner without them fails the rails, not the code they check.
test('CI sets up python3 and npm before the gate stages the pinned workspace', () => {
  const gateRunLine = gateWorkflowLineOf(/run: .*scripts\/check\.sh/)

  assert.ok(gateWorkflowLineOf(/uses: actions\/setup-python@/) < gateRunLine, 'python3 is set up after the gate runs')
  assert.ok(gateWorkflowLineOf(/uses: actions\/setup-node@/) < gateRunLine, 'npm is set up after the gate runs')
})

function reRunsShellRails(changedPath) {
  const script = `${shellFunction(CHECK_SCRIPT, 'shell_rails_changed')}\nshell_rails_changed`
  const grepRun = spawnSync('bash', ['-c', script], { input: `${changedPath}\n`, encoding: 'utf8' })
  assert.equal(grepRun.stderr, '', `shell_rails_changed failed: ${grepRun.stderr}`)

  return grepRun.status === 0
}

test('the smart gate reruns the shell rails when the pins or the CI workflow change', () => {
  assert.equal(reRunsShellRails('pinned-sources.json'), true)
  assert.equal(reRunsShellRails('.github/workflows/pr-gate.yml'), true)
  assert.equal(reRunsShellRails('scripts/pack-plugins.sh'), true)
  assert.equal(reRunsShellRails('src/main/index.ts'), false)
})
