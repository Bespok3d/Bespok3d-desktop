// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The dev build number rail: a plugin not on Live ships in the dev bundle as X.Y.Z-dev.N, and N moves
// only when that plugin's source changed. A wrong N either hides a real update from the store (N did
// not move) or offers a fake one (N moved on an unchanged plugin).
//
// Run with: node --test scripts/test/dev-build-number.test.mjs

import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { promises as fsPromises } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, after } from 'node:test'
import assert from 'node:assert/strict'

import { assignBuildNumbers, nextBuildNumber, releaseTriple, stampDevVersions } from '../dev-build-number.mjs'
import { isUnreleased, liveCatalog, liveVersions } from '../dev-unreleased.mjs'

const scratchDirs = []

after(function removeScratchDirs() {
  scratchDirs.forEach((scratchDir) => rmSync(scratchDir, { recursive: true, force: true }))
})

function scratchOutputDir() {
  const outputDir = mkdtempSync(join(tmpdir(), 'dev-build-number-'))
  scratchDirs.push(outputDir)

  return outputDir
}

function source(dir, version, fingerprint) {
  return { dir, key: dir, name: dir, version, fingerprint }
}

test('a plugin built for the first time is build 1', () => {
  assert.equal(nextBuildNumber(undefined, '0.1.4', 'fp-a', 0), 1)
})

test('an unchanged plugin keeps its build number', () => {
  assert.equal(nextBuildNumber({ triple: '0.1.4', number: 6, fingerprint: 'fp-a' }, '0.1.4', 'fp-a', 6), 6)
})

test('a changed plugin takes the next build number', () => {
  assert.equal(nextBuildNumber({ triple: '0.1.4', number: 6, fingerprint: 'fp-a' }, '0.1.4', 'fp-b', 6), 7)
})

test('a new release triple starts again at build 1', () => {
  assert.equal(nextBuildNumber({ triple: '0.1.4', number: 6, fingerprint: 'fp-a' }, '0.1.5', 'fp-b', 0), 1)
})

test('the release triple is read from a plain, pre or dev version', () => {
  assert.equal(releaseTriple('0.1.4'), '0.1.4')
  assert.equal(releaseTriple('0.1.4-pre.3'), '0.1.4')
  assert.equal(releaseTriple('0.1.4-dev.6'), '0.1.4')
})

test('a version with no release triple is refused', () => {
  assert.throws(() => releaseTriple('dev'), /release triple/)
})

test('two dirs with the same plugin id never share one name and version', () => {
  const plugin = { dir: 'plugins/foo', key: 'plugins/foo', name: 'foo', version: '0.2.0', fingerprint: 'fp-plugin' }
  const variant = { dir: 'plugins/foo-dev', key: 'plugins/foo-dev', name: 'foo', version: '0.2.0', fingerprint: 'fp-variant' }
  const { versions } = assignBuildNumbers({}, [plugin, variant])
  assert.equal(versions['plugins/foo'], '0.2.0-dev.1')
  assert.equal(versions['plugins/foo-dev'], '0.2.0-dev.2')
})

test('a changed dir never takes a number its same-id sibling held in an earlier build', () => {
  const plugin = { key: 'plugins/foo', name: 'foo', version: '0.2.0', fingerprint: 'fp-plugin' }
  const variant = { key: 'plugins/foo-dev', name: 'foo', version: '0.2.0', fingerprint: 'fp-variant' }
  const first = assignBuildNumbers({}, [plugin, variant])
  const second = assignBuildNumbers(first.counters, [{ ...plugin, fingerprint: 'fp-plugin-2' }, variant])
  assert.equal(second.versions['plugins/foo'], '0.2.0-dev.3')
  assert.equal(second.versions['plugins/foo-dev'], '0.2.0-dev.2')
})

test('counters written without a plugin name still keep numbers apart', () => {
  const legacy = { 'plugins/foo-dev': { triple: '0.2.0', number: 2, fingerprint: 'fp-variant' } }
  const plugin = { key: 'plugins/foo', name: 'foo', version: '0.2.0', fingerprint: 'fp-plugin' }
  const variant = { key: 'plugins/foo-dev', name: 'foo', version: '0.2.0', fingerprint: 'fp-variant' }
  const { versions } = assignBuildNumbers(legacy, [plugin, variant])
  assert.equal(versions['plugins/foo'], '0.2.0-dev.3')
  assert.equal(versions['plugins/foo-dev'], '0.2.0-dev.2')
})

test('a counter file that cannot be read stops the build', async () => {
  const outputDir = scratchOutputDir()
  const unreadable = { ...fsPromises, readFile: () => Promise.reject(Object.assign(new Error('denied'), { code: 'EACCES' })) }
  await assert.rejects(stampDevVersions(unreadable, join, outputDir, [source('foo', '0.1.4', 'fp-a')]), /denied/)
})

test('the build number survives between builds and moves only on a change', async () => {
  const outputDir = scratchOutputDir()
  const first = await stampDevVersions(fsPromises, join, outputDir, [source('foo', '0.1.4', 'fp-a')])
  const rebuilt = await stampDevVersions(fsPromises, join, outputDir, [source('foo', '0.1.4', 'fp-a')])
  const changed = await stampDevVersions(fsPromises, join, outputDir, [source('foo', '0.1.4', 'fp-b')])
  assert.equal(first.get('foo'), '0.1.4-dev.1')
  assert.equal(rebuilt.get('foo'), '0.1.4-dev.1')
  assert.equal(changed.get('foo'), '0.1.4-dev.2')
  const counters = JSON.parse(readFileSync(join(outputDir, 'dev-build-numbers.json'), 'utf8'))
  assert.deepEqual(counters.foo, { name: 'foo', triple: '0.1.4', number: 2, fingerprint: 'fp-b' })
})

test('a build with nothing to stamp writes no counter file', async () => {
  const outputDir = scratchOutputDir()
  const stamped = await stampDevVersions(fsPromises, join, outputDir, [])
  assert.equal(stamped.size, 0)
  assert.equal(existsSync(join(outputDir, 'dev-build-numbers.json')), false)
})

test('Live versions cover plugins and collections', () => {
  const catalog = { units: [{ name: 'foo', version: '0.1.4' }], collections: [{ name: 'bar', version: '1.0.0' }] }
  assert.deepEqual([...liveVersions(catalog)].sort(), ['bar@1.0.0', 'foo@0.1.4'])
})

test('a plugin is unreleased when its exact version is not on Live', () => {
  const live = new Set(['foo@0.1.4'])
  assert.equal(isUnreleased({ name: 'foo', version: '0.1.4' }, live), false)
  assert.equal(isUnreleased({ name: 'foo', version: '0.1.5' }, live), true)
  assert.equal(isUnreleased({ name: 'baz', version: '0.1.0' }, live), true)
})

test('with Live not read, only a version with a suffix counts as unreleased', () => {
  assert.equal(isUnreleased({ name: 'foo', version: '0.1.4' }, null), false)
  assert.equal(isUnreleased({ name: 'foo', version: '0.1.5-pre.1' }, null), true)
})

test('a child list that cannot be read leaves the rest of Live read', async () => {
  const served = {
    'https://lists.invalid/root.json': { plugins: [{ name: 'foo', version: '0.1.4' }], lists: [{ url: 'https://lists.invalid/good.json' }, { url: 'https://lists.invalid/gone.json' }] },
    'https://lists.invalid/good.json': { plugins: [{ name: 'bar', version: '1.0.0' }] },
  }
  function bytes(url) {
    const indexUrl = url.replace(/\.sig$/, '')
    if (!served[indexUrl]) return Promise.reject(new Error(`HTTP 404: ${url}`))

    return Promise.resolve(Buffer.from(url.endsWith('.sig') ? 'signature' : JSON.stringify(served[indexUrl])))
  }
  const services = { http: { bytes }, tooling: { verifyDetached: () => Promise.resolve(true) } }
  const warnings = []
  const catalog = await liveCatalog('https://lists.invalid/root.json', 'key', services, (line) => warnings.push(line))
  assert.deepEqual([...liveVersions(catalog)].sort(), ['bar@1.0.0', 'foo@0.1.4'])
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /gone\.json/)
})
