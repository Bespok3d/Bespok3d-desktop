// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A sandboxed renderer's preload may require 'electron' and nothing else: a shared chunk or an npm
// package left outside the bundle would fail to load, and the adapter job would never get its port.
// Runs on the bundle `electron-vite build` just wrote, so the gate runs it after "app builds".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const repository = join(dirname(fileURLToPath(import.meta.url)), '../..')
const SANDBOX_PRELOAD = join(repository, 'out/preload/adapter-sandbox.js')
const REQUIRED_MODULE = /require\(["']([^"']+)["']\)/g

test('the built adapter sandbox preload needs only electron', () => {
  const preloadCode = readFileSync(SANDBOX_PRELOAD, 'utf8')
  const requiredModules = [...new Set([...preloadCode.matchAll(REQUIRED_MODULE)].map((match) => match[1]))]

  assert.deepEqual(requiredModules, ['electron'])
  assert.doesNotMatch(preloadCode, /^\s*import\s/m)
  assert.doesNotMatch(preloadCode, /\bimport\s*\(/)
})
