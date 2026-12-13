// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { existsSync, readdirSync, readFileSync } from 'fs'
import { join } from 'path'
import { fileURLToPath } from 'url'
import { describe, it, expect } from 'vitest'
import { pinnedRepoFile, pinNames, pluginManifestsAtPins, pluginPinNames } from './pinned-source.test.helpers'

const HELPERS_SOURCE = readFileSync(new URL('./pinned-source.test.helpers.ts', import.meta.url), 'utf-8')

const SIBLING_PLUGINS_DIR = fileURLToPath(new URL('../../../plugins', import.meta.url))
// Read once at load: reading every plugin repo at its pin takes seconds, longer than one test may run.
const MANIFEST_NAMES_AT_PINS = pluginManifestsAtPins().map((manifest) => manifest.name)

describe('a drift guard reading another repo at its pin', () => {
  it('has a pin for every repo the drift guards compare with', () => {
    const pluginPins = pluginPinNames()

    expect(pinNames().filter((pinName) => !pluginPins.includes(pinName)).sort()).toEqual(['adapters', 'daemon', 'main-index'])
  })

  it.skipIf(!existsSync(SIBLING_PLUGINS_DIR))('pins every plugin repo beside this one, so a new repo is never left out of the manifest tests', () => {
    expect(siblingPluginRepoFolders()).toEqual(pluginPinNames().sort())
  })

  it('reads the plugin manifests at their pins, so a clone of this repo alone tests the real plugins', () => {
    expect(MANIFEST_NAMES_AT_PINS).toEqual(expect.arrayContaining(['camera-hw-accel', 'remote-screen']))
    expect(new Set(MANIFEST_NAMES_AT_PINS).size).toBe(MANIFEST_NAMES_AT_PINS.length)
  })

  it('reads the source at the pinned commit', () => {
    expect(pinnedRepoFile('daemon', 'version.py')).toMatch(/\d+\.\d+\.\d+/)
  })

  it('fails, naming the file, the repo and the commit, when the pinned commit lacks the file', () => {
    expect(() => pinnedRepoFile('daemon', 'no-such-file.py')).toThrow(/no-such-file\.py .*Bespok3d\/daemon .*[0-9a-f]{40}/)
  })

  // vitest --changed reruns a test only when a module it imports changed, so a pin read from disk alone
  // would let the smart gate stay green after a pin move.
  it('imports the pins, so moving one reruns the drift guards in the smart gate', () => {
    expect(HELPERS_SOURCE).toMatch(/^import \w+ from '\.\.\/\.\.\/pinned-sources\.json'$/m)
  })
})

function siblingPluginRepoFolders(): string[] {
  return readdirSync(SIBLING_PLUGINS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(SIBLING_PLUGINS_DIR, entry.name, '.git')))
    .map((entry) => entry.name)
    .sort()
}
