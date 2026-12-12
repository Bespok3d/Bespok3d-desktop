// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, describe, it, expect } from 'vitest'
import { siblingSource } from './sibling-source.test.helpers'

const workDir = mkdtempSync(join(tmpdir(), 'b3d-sibling-source-'))

afterAll(() => rmSync(workDir, { recursive: true, force: true }))

describe('a drift guard reading a sibling repo', () => {
  it('fails, naming the repo to check out, when the sibling source is missing', () => {
    var missingSource = join(workDir, 'daemon', 'version.py')

    expect(() => siblingSource(missingSource, 'daemon')).toThrow(`${missingSource} is missing: check out the daemon repo beside this one, or follow the file if daemon moved it.`)
  })

  it('reads the sibling source when it is there', () => {
    var presentSource = join(workDir, 'present.py')
    writeFileSync(presentSource, 'VERSION = "1.2.3"\n')

    expect(siblingSource(presentSource, 'daemon')).toBe('VERSION = "1.2.3"\n')
  })
})
