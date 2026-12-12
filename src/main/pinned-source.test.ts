// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { pinnedRepoFile, pinNames } from './pinned-source.test.helpers'

describe('a drift guard reading another repo at its pin', () => {
  it('has a pin for every repo the drift guards compare with', () => {
    expect(pinNames().sort()).toEqual(['adapters', 'daemon'])
  })

  it('reads the source at the pinned commit', () => {
    expect(pinnedRepoFile('daemon', 'version.py')).toMatch(/\d+\.\d+\.\d+/)
  })

  it('fails, naming the repo and the pin to move, when the pinned commit lacks the file', () => {
    expect(() => pinnedRepoFile('daemon', 'no-such-file.py')).toThrow(/no-such-file\.py is missing from Bespok3d\/daemon at [0-9a-f]{40}: if Bespok3d\/daemon moved it, follow the file and move the pin/)
  })
})
