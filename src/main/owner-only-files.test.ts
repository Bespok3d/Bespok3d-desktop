// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync, statSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'

var secretsDir = ''

const LOCKED_FILE_NAME = 'owned-by-someone-else.json'

vi.mock('fs', async (importOriginal) => {
  const realFs = await importOriginal<typeof import('fs')>()

  return {
    ...realFs,
    chmodSync: vi.fn((path: string, mode: number) => {
      if (path.endsWith(LOCKED_FILE_NAME)) throw new Error('EPERM: operation not permitted')
      realFs.chmodSync(path, mode)
    }),
  }
})

import { makeFilesOwnerOnly, OWNER_ONLY_FILE_MODE } from './owner-only-files'

beforeEach(() => { secretsDir = mkdtempSync(join(tmpdir(), 'b3d-owner-only-')) })
afterEach(() => rmSync(secretsDir, { recursive: true, force: true }))

// An unhandled chmod failure ran at app start, before any window opened, so the app showed nothing.
describe('a secret file the app cannot change at start', () => {
  it('is logged, and the app goes on fixing the others', () => {
    const fixableFile = join(secretsDir, 'printer.json')
    writeFileSync(fixableFile, '{}', { mode: 0o644 })
    writeFileSync(join(secretsDir, LOCKED_FILE_NAME), '{}', { mode: 0o644 })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    expect(() => makeFilesOwnerOnly(secretsDir)).not.toThrow()

    expect(statSync(fixableFile).mode & 0o777).toBe(OWNER_ONLY_FILE_MODE)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(LOCKED_FILE_NAME))
    warn.mockRestore()
  })
})
