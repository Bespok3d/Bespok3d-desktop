// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The bundle names the list key at the main-index pin as its publisher, and the online index is signed
// with the key live on main-index main. A release must stop before it bumps, builds or publishes
// anything when the two differ, instead of shipping a publisher the online index no longer uses.
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKey, readKey } from 'openpgp'

import { LIST_PUBLIC_KEY_IN_MAIN_INDEX, SIGNING_KEY_VAR } from '../bundle-signing.mjs'
import { liveListKeyUrl, PERSONAL_SIGNING_KEY_VAR, staleListKey } from '../live-list-key.mjs'
import { APP_REPO_DIR, makeScratchOutputDir } from './builder-checkout.mjs'

const RELEASE_SCRIPT = join(APP_REPO_DIR, 'scripts', 'release.sh')
const MAIN_INDEX_REPOSITORY = 'Bespok3d/main-index'
const PINNED_KEY = '-----BEGIN PGP PUBLIC KEY BLOCK-----\n\npinned list key\n-----END PGP PUBLIC KEY BLOCK-----\n'
const ROTATED_KEY = '-----BEGIN PGP PUBLIC KEY BLOCK-----\n\nrotated list key\n-----END PGP PUBLIC KEY BLOCK-----\n'

function gitIn(cloneDir, gitArgs) {
  return execFileSync('git', ['-C', cloneDir, ...gitArgs], { encoding: 'utf8' }).trim()
}

// A workspace holding an app repo whose pins name a main-index sibling with PINNED_KEY committed.
function workspaceWithPinnedKey(pinnedKey = PINNED_KEY) {
  const workspaceDir = makeScratchOutputDir('list-key-workspace-')
  const mainIndexDir = join(workspaceDir, 'main-index')
  const appDir = join(workspaceDir, 'app')
  mkdirSync(join(mainIndexDir, 'keys'), { recursive: true })
  mkdirSync(appDir)
  writeFileSync(join(mainIndexDir, LIST_PUBLIC_KEY_IN_MAIN_INDEX), pinnedKey)
  gitIn(mainIndexDir, ['init', '-q'])
  gitIn(mainIndexDir, ['add', '.'])
  gitIn(mainIndexDir, ['-c', 'user.name=rail', '-c', 'user.email=rail@example.invalid', 'commit', '-q', '-m', 'list key'])
  const pinnedCommit = gitIn(mainIndexDir, ['rev-parse', 'HEAD'])
  const pinsFile = join(appDir, 'pinned-sources.json')
  const pins = { 'main-index': { repository: MAIN_INDEX_REPOSITORY, commit: pinnedCommit, sibling: '../main-index' } }
  writeFileSync(pinsFile, JSON.stringify(pins))

  return { pinsFile, pinnedCommit }
}

function liveServing(liveKey, requestedUrls) {
  async function bytes(url) {
    requestedUrls.push(url)

    return Buffer.from(liveKey)
  }

  return { bytes }
}

test('the live key is read from main-index main, the branch the online index is published from', async () => {
  const { pinsFile } = workspaceWithPinnedKey()
  const requestedUrls = []
  await staleListKey({ pinsFile, http: liveServing(PINNED_KEY, requestedUrls), signingKey: null })

  assert.deepEqual(requestedUrls, [`https://raw.githubusercontent.com/${MAIN_INDEX_REPOSITORY}/main/${LIST_PUBLIC_KEY_IN_MAIN_INDEX}`])
  assert.equal(liveListKeyUrl(MAIN_INDEX_REPOSITORY), requestedUrls[0])
})

test('a pinned key that is the live one lets the release go on, whatever line endings it was saved with', async () => {
  const { pinsFile } = workspaceWithPinnedKey()
  const liveWithWindowsLineEndings = PINNED_KEY.replace(/\n/g, '\r\n')

  assert.equal(await staleListKey({ pinsFile, http: liveServing(liveWithWindowsLineEndings, []), signingKey: null }), null)
})

test('a pinned key that is not the live one stops the release with a plain message', async () => {
  const { pinsFile, pinnedCommit } = workspaceWithPinnedKey()
  const message = await staleListKey({ pinsFile, http: liveServing(ROTATED_KEY, []), signingKey: null })

  assert.match(message, new RegExp(`the list key at the main-index pin \\(${pinnedCommit}\\) is not the key live on main-index main`))
  assert.match(message, /Move the main-index pin in pinned-sources\.json/)
  assert.match(message, /Nothing was built or published\./)
})

test('a live key that cannot be read stops the release with a plain message', async () => {
  const { pinsFile } = workspaceWithPinnedKey()
  const unreachable = { bytes: () => Promise.reject(new Error('HTTP 503: https://raw.githubusercontent.com/')) }

  await assert.rejects(
    staleListKey({ pinsFile, http: unreachable, signingKey: null }),
    /could not read the list key live on main-index main \(HTTP 503: .*\)\. Nothing was built or published\./,
  )
})

test('a main-index pin that cannot be read stops the release with a plain message', async () => {
  const workspaceDir = makeScratchOutputDir('list-key-no-pin-')
  const pinsFile = join(workspaceDir, 'pinned-sources.json')
  writeFileSync(pinsFile, JSON.stringify({}))

  await assert.rejects(
    staleListKey({ pinsFile, http: liveServing(PINNED_KEY, []), signingKey: null }),
    { message: /^Error: could not read the list key at the main-index pin \(.*has no pin named main-index\)\. Nothing was built or published\.$/ },
  )
})

function listKeyPair() {
  return generateKey({ type: 'ecc', userIDs: [{ name: 'fixture list signer' }], format: 'armored' })
}

async function fingerprintOf(armoredPublicKey) {
  return (await readKey({ armoredKey: armoredPublicKey })).getFingerprint()
}

function restoreEnvironment(name, value) {
  if (value === undefined) delete process.env[name]
  else process.env[name] = value
}

test('a signing key that is the live list key lets a signed release go on', async () => {
  const liveListKey = await listKeyPair()
  const { pinsFile } = workspaceWithPinnedKey(liveListKey.publicKey)

  assert.equal(await staleListKey({ pinsFile, http: liveServing(liveListKey.publicKey, []), signingKey: { variable: SIGNING_KEY_VAR, armoredKey: liveListKey.privateKey } }), null)
})

test('a signing key that is not the live list key stops a signed release, naming both fingerprints', async () => {
  const [liveListKey, otherSigningKey] = await Promise.all([listKeyPair(), listKeyPair()])
  const { pinsFile } = workspaceWithPinnedKey(liveListKey.publicKey)
  const message = await staleListKey({ pinsFile, http: liveServing(liveListKey.publicKey, []), signingKey: { variable: SIGNING_KEY_VAR, armoredKey: otherSigningKey.privateKey } })

  assert.match(message ?? '', new RegExp(`^Error: REGISTRY_SIGNING_KEY signs as ${await fingerprintOf(otherSigningKey.publicKey)}`))
  assert.match(message, new RegExp(`list key live on main-index main is ${await fingerprintOf(liveListKey.publicKey)}`))
  assert.match(message, /Nothing was built or published\.$/)
})

test('a personal BESPOK3D_REGISTRY_SIGNING_KEY is checked when REGISTRY_SIGNING_KEY is not set, as release.sh signs with it', async (context) => {
  const [liveListKey, otherSigningKey] = await Promise.all([listKeyPair(), listKeyPair()])
  const { pinsFile } = workspaceWithPinnedKey(liveListKey.publicKey)
  const savedKeys = { REGISTRY_SIGNING_KEY: process.env.REGISTRY_SIGNING_KEY, BESPOK3D_REGISTRY_SIGNING_KEY: process.env.BESPOK3D_REGISTRY_SIGNING_KEY }
  context.after(() => Object.entries(savedKeys).forEach(([name, value]) => restoreEnvironment(name, value)))
  delete process.env.REGISTRY_SIGNING_KEY
  process.env.BESPOK3D_REGISTRY_SIGNING_KEY = otherSigningKey.privateKey

  assert.match(await staleListKey({ pinsFile, http: liveServing(liveListKey.publicKey, []) }) ?? '', /^Error: BESPOK3D_REGISTRY_SIGNING_KEY signs as /)
})

test('the check picks the signing key by the same rule release.sh signs with', () => {
  const releaseScript = readFileSync(RELEASE_SCRIPT, 'utf8')

  assert.ok(releaseScript.includes(`if [ -n "\${${SIGNING_KEY_VAR}:-}" ] || [ -z "\${${PERSONAL_SIGNING_KEY_VAR}:-}" ]; then`), 'release.sh no longer lets an already-set signing key win')
  assert.ok(releaseScript.includes(`export ${SIGNING_KEY_VAR}="$${PERSONAL_SIGNING_KEY_VAR}"`), 'release.sh no longer falls back to the personal signing key')
})

test('release.sh publish on its own checks no signing key, as it signs nothing', () => {
  const mergedOutput = 'exec bash "$0" "$@" 2>&1'
  const attempt = spawnSync('bash', ['-c', mergedOutput, RELEASE_SCRIPT, 'live', 'publish', '--dry-run'], { cwd: APP_REPO_DIR, encoding: 'utf8' })
  const keyCheckLine = attempt.stdout.split('\n').find((line) => line.startsWith('DRY-RUN would run:') && line.includes('live-list-key.mjs')) ?? ''

  assert.match(keyCheckLine, /env -u REGISTRY_SIGNING_KEY -u BESPOK3D_REGISTRY_SIGNING_KEY node /, attempt.stdout)
})

// The dry-run bump line goes to stderr and the rest to stdout, so the streams are merged in the
// order release.sh wrote them; reading them apart would put every stderr line last.
test('release.sh checks the list key before it bumps or builds anything', () => {
  const mergedOutput = 'exec bash "$0" "$@" 2>&1'
  const attempt = spawnSync('bash', ['-c', mergedOutput, RELEASE_SCRIPT, 'live', 'bump', '--dry-run'], { cwd: APP_REPO_DIR, encoding: 'utf8' })
  const printedLines = attempt.stdout.split('\n')
  const keyCheckLine = printedLines.findIndex((line) => line.startsWith('DRY-RUN would run:') && line.includes('live-list-key.mjs'))
  const bumpLine = printedLines.findIndex((line) => line.startsWith('DRY-RUN would bump version'))
  const firstBuildLine = printedLines.findIndex((line) => line.includes('package:live'))

  assert.notEqual(keyCheckLine, -1, `release.sh never checks the list key:\n${printedLines.join('\n')}`)
  assert.ok(bumpLine > keyCheckLine, 'release.sh bumps before it checks the list key')
  assert.ok(firstBuildLine > keyCheckLine, 'release.sh builds before it checks the list key')
})
