// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFileSync } from 'fs'
import { describe, it, expect } from 'vitest'
import { pinnedRepoFile, pinNames } from './pinned-source.test.helpers'

const HELPERS_SOURCE = readFileSync(new URL('./pinned-source.test.helpers.ts', import.meta.url), 'utf-8')

describe('a drift guard reading another repo at its pin', () => {
  it('has a pin for every repo the drift guards compare with', () => {
    expect(pinNames().sort()).toEqual(['adapters', 'daemon'])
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
