// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A sandboxed renderer's preload may require 'electron' and nothing else: a shared chunk or an npm
// package left outside the bundle would fail to load. The main window and the adapter job are both
// sandboxed, so neither preload can reach a Node global such as Buffer either.
// Runs on the bundle `electron-vite build` just wrote, so the gate runs it after "app builds".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const repository = join(dirname(fileURLToPath(import.meta.url)), '../..')
const SANDBOX_PRELOADS = ['index.js', 'adapter-sandbox.js']
const REQUIRED_MODULE = /require\(["']([^"']+)["']\)/g
const NODE_ONLY_GLOBAL = /\b(Buffer|setImmediate|clearImmediate|__dirname|__filename)\b/

function testPreload(preloadName) {
  test(`the built ${preloadName} preload needs only electron`, () => {
    const preloadCode = readFileSync(join(repository, 'out/preload', preloadName), 'utf8')
    const requiredModules = [...new Set([...preloadCode.matchAll(REQUIRED_MODULE)].map((match) => match[1]))]

    assert.deepEqual(requiredModules, ['electron'])
    assert.doesNotMatch(preloadCode, /^\s*import\s/m)
    assert.doesNotMatch(preloadCode, /\bimport\s*\(/)
    assert.doesNotMatch(preloadCode, NODE_ONLY_GLOBAL)
  })
}

SANDBOX_PRELOADS.forEach(testPreload)

// The page gets window.b3d and nothing else: a second, general bridge would hand any script in the
// page raw IPC to every channel.
test('the built app preload gives the page window.b3d alone', () => {
  const preloadCode = readFileSync(join(repository, 'out/preload/index.js'), 'utf8')
  const exposedNames = [...preloadCode.matchAll(/exposeInMainWorld\(\s*["']([^"']+)["']/g)].map((match) => match[1])

  assert.deepEqual(exposedNames, ['b3d'])
})
