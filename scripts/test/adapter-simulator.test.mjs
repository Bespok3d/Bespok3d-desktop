// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The adapter simulator rail: the buttons move the list as their labels say, each package is the U1
// package renamed and signed by the run key with its files untouched, and the server serves only what
// the list names, signed. Built on a small stand-in U1 package so it needs no sibling adapters repo.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import AdmZip from 'adm-zip'
import * as openpgp from 'openpgp'
import { makeRunKey, variantPackage } from '../adapter-simulator/packages.mjs'
import { startSimulator } from '../adapter-simulator/server.mjs'
import { afterAction, isOffered, servedList, START, VARIANTS } from '../adapter-simulator/world.mjs'

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const CLIENT_SOURCE = Buffer.from('export default {}\n')
const U1_ENTRY = { name: 'snapmaker-u1', version: '1.2.0-pre', sdk_version: 1, download_url: 'snapmaker-u1-1.2.0-pre.b3', picker: { label: 'Snapmaker U1', maker: 'Snapmaker' } }

function standInU1Package() {
  const manifest = {
    name: 'snapmaker-u1',
    kind: 'adapter',
    title: 'Snapmaker U1',
    version: '1.2.0-pre',
    files: [{ path: 'files/client.js', sha256: createHash('sha256').update(CLIENT_SOURCE).digest('hex'), mode: '644' }],
    adapter: { vendor: 'Snapmaker', description: 'stand-in' },
  }
  const archive = new AdmZip()
  archive.addFile('manifest.json', Buffer.from(JSON.stringify(manifest)))
  archive.addFile('manifest.json.sig', Buffer.from('old signature'))
  archive.addFile('files/client.js', CLIENT_SOURCE)

  return archive.toBuffer()
}

async function signedBy(signedBytes, armoredSignature, publicKey) {
  const verification = await openpgp.verify({
    message: await openpgp.createMessage({ binary: signedBytes }),
    signature: await openpgp.readSignature({ armoredSignature }),
    verificationKeys: await openpgp.readKey({ armoredKey: publicKey }),
  })

  return verification.signatures[0].verified
}

function worldAfter(actionNames) {
  return actionNames.reduce(afterAction, START)
}

describe('the simulated list moves as the buttons say', () => {
  it('starts with U1 1.2.0 only, nothing pulled', () => assert.deepEqual(START, { listed: ['u1-1.2.0'], pulled: {} }))
  it('adds the new adapter, then the U1 update', () => {
    assert.deepEqual(worldAfter(['add-new-adapter', 'publish-u1-update']).listed, ['u1-1.2.0', 'klipper-1.0.0', 'u1-1.3.0'])
  })
  it('pulling the update keeps it listed with its reason, and leaves 1.2.0 offered', () => {
    const world = worldAfter(['publish-u1-update', 'pull-u1-update'])
    assert.deepEqual(world.listed, ['u1-1.2.0', 'u1-1.3.0'])
    assert.match(world.pulled['u1-1.3.0'], /1\.3\.0 had a bug/)
    assert.deepEqual([isOffered(world, 'u1-1.2.0'), isOffered(world, 'u1-1.3.0')], [true, false])
  })
  it('pulling the U1 pulls every listed U1 version with the same reason, and no other adapter', () => {
    const world = worldAfter(['add-new-adapter', 'publish-u1-update', 'pull-u1'])
    assert.deepEqual(Object.keys(world.pulled).sort(), ['u1-1.2.0', 'u1-1.3.0'])
    assert.equal(world.pulled['u1-1.2.0'], world.pulled['u1-1.3.0'])
  })
  it('pulls only what is listed: pulling an update never published pulls nothing', () => {
    assert.deepEqual(worldAfter(['pull-u1-update']), START)
  })
  it('publishing a pulled version again takes the pull back', () => {
    assert.deepEqual(worldAfter(['publish-u1-update', 'pull-u1-update', 'publish-u1-update']).pulled, {})
  })
  it('reset brings back the start, pulls cleared', () => {
    assert.deepEqual(worldAfter(['add-new-adapter', 'publish-u1-update', 'pull-u1', 'reset']), START)
  })
  it('an unknown action and a repeated one change nothing', () => {
    const added = afterAction(START, 'add-new-adapter')
    assert.deepEqual(afterAction(START, 'no-such-button'), START)
    assert.deepEqual(afterAction(added, 'add-new-adapter'), added)
  })
  it('every listed entry points at the simulator for its package', () => {
    const list = servedList({ listed: ['u1-1.3.0', 'klipper-1.0.0'], pulled: {} }, U1_ENTRY, 'http://127.0.0.1:9', 'run-fingerprint')
    assert.deepEqual(list.adapters.map((entry) => [entry.name, entry.version, entry.download_url]), [
      ['snapmaker-u1', '1.3.0', 'http://127.0.0.1:9/packages/snapmaker-u1-1.3.0.b3'],
      ['sim-klipper', '1.0.0', 'http://127.0.0.1:9/packages/sim-klipper-1.0.0.b3'],
    ])
    assert.deepEqual(list.adapters[1].picker, { label: 'Simulated Klipper printer', maker: 'Simulator' })
  })
  it('marks a pulled entry with the reason the app shows the user, and only that one', () => {
    const world = { listed: ['u1-1.2.0', 'u1-1.3.0'], pulled: { 'u1-1.3.0': 'it stops prints' } }
    const list = servedList(world, U1_ENTRY, 'http://127.0.0.1:9', 'run-fingerprint')
    assert.deepEqual(list.adapters.map((entry) => entry.pulled_reason), [undefined, 'it stops prints'])
  })
  it('leaves out the doc paths of the packed folder, which the simulator does not serve', () => {
    const packedEntry = { ...U1_ENTRY, doc_url: 'snapmaker-u1/doc/README.md', changelog_url: 'snapmaker-u1/doc/CHANGELOG.md' }
    const [listed] = servedList({ listed: ['u1-1.2.0'], pulled: {} }, packedEntry, 'http://127.0.0.1:9', 'run-fingerprint').adapters
    assert.deepEqual([listed.doc_url, listed.changelog_url], [undefined, undefined])
  })
})

describe('a simulated package', () => {
  const runKeyPromise = makeRunKey()

  it('is the U1 package renamed, with a manifest signed by the run key and its files untouched', async () => {
    const runKey = await runKeyPromise
    const archive = new AdmZip(await variantPackage(standInU1Package(), 'klipper-1.0.0', runKey))
    const manifestBytes = archive.readFile('manifest.json')
    const manifest = JSON.parse(manifestBytes.toString('utf8'))
    const named = [manifest.name, manifest.version, manifest.title, manifest.adapter.vendor, manifest.adapter.description]
    assert.deepEqual(named, ['sim-klipper', '1.0.0', 'Simulated Klipper printer', 'Simulator', VARIANTS['klipper-1.0.0'].description])
    assert.equal(await signedBy(manifestBytes, archive.readAsText('manifest.json.sig'), runKey.publicKey), true)
    assert.deepEqual(archive.readFile('files/client.js'), CLIENT_SOURCE)
    assert.equal(archive.getEntries().filter((entry) => entry.entryName === 'manifest.json.sig').length, 1)
  })
})

describe('the simulator server', () => {
  const state = {}
  before(async () => {
    state.runKey = await makeRunKey()
    const packages = new Map(await Promise.all(['u1-1.2.0', 'klipper-1.0.0'].map(async (variantKey) => [variantKey, await variantPackage(standInU1Package(), variantKey, state.runKey)])))
    Object.assign(state, await startSimulator({ u1Entry: U1_ENTRY, packages, runKey: state.runKey }))
  })
  after(() => state.server.close())

  function served(path, method = 'GET') {
    return fetch(`${state.simulation.baseUrl}${path}`, { method, redirect: 'manual' })
  }

  it('serves a list signed by the run key', async () => {
    const listBytes = Buffer.from(await (await served('/index.json')).arrayBuffer())
    const listSignature = await (await served('/index.json.sig')).text()
    assert.equal(await signedBy(listBytes, listSignature, state.runKey.publicKey), true)
    assert.deepEqual(JSON.parse(listBytes).adapters.map((entry) => entry.name), ['snapmaker-u1'])
  })
  it('refuses a package the list does not name, and serves it once a button lists it', async () => {
    assert.equal((await served('/packages/sim-klipper-1.0.0.b3')).status, 404)
    assert.equal((await served('/action/add-new-adapter', 'POST')).status, 303)
    assert.equal((await served('/packages/sim-klipper-1.0.0.b3')).status, 200)
  })
  it('stops serving a package once its version is pulled, and shows the reason on the control page', async () => {
    await served('/action/reset', 'POST')
    await served('/action/pull-u1', 'POST')
    assert.equal((await served('/packages/snapmaker-u1-1.2.0.b3')).status, 404)
    assert.match(await (await served('/')).text(), /pulled: Simulated pull: the U1 adapter is withdrawn/)
    await served('/action/reset', 'POST')
    assert.equal((await served('/packages/snapmaker-u1-1.2.0.b3')).status, 200)
  })
  it('logs the app reads on the control page, never the browser looking at the page', async () => {
    await served('/index.json.sig')
    await served('/view/index.json')
    await served('/favicon.ico')
    const loggedPaths = state.simulation.requests.map((request) => request.path)
    assert.equal(loggedPaths[0], '/index.json.sig')
    assert.equal(loggedPaths.some((path) => path === '/view/index.json' || path === '/favicon.ico'), false)
    assert.match(await (await served('/')).text(), /\/index\.json\.sig/)
  })
  it('runs two quick clicks one after the other, so neither change is lost', async () => {
    await served('/action/reset', 'POST')
    await Promise.all([served('/action/add-new-adapter', 'POST'), served('/action/publish-u1-update', 'POST')])
    assert.deepEqual([...state.simulation.world.listed].sort(), ['klipper-1.0.0', 'u1-1.2.0', 'u1-1.3.0'])
  })
})

describe('npm run dev:simulate', () => {
  it('launches the simulator, after the same packing as npm run dev', () => {
    const scripts = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')).scripts
    assert.equal(scripts['dev:simulate'], 'node ./scripts/adapter-simulator.mjs')
    assert.equal(scripts['predev:simulate'], scripts.predev)
  })
})
