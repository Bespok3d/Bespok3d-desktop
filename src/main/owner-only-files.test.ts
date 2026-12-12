// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, statSync, chmodSync } from 'fs'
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

import { makeSecretFolderOwnerOnly, ownerOnlyFolder, OWNER_ONLY_FILE_MODE, OWNER_ONLY_FOLDER_MODE } from './owner-only-files'

beforeEach(() => { secretsDir = mkdtempSync(join(tmpdir(), 'b3d-owner-only-')) })
afterEach(() => rmSync(secretsDir, { recursive: true, force: true }))

function permissionBits(path: string): number {
  return statSync(path).mode & 0o777
}

// An unhandled chmod failure ran at app start, before any window opened, so the app showed nothing.
describe('a secret file the app cannot change at start', () => {
  it('is logged, and the app goes on fixing the others', () => {
    const fixableFile = join(secretsDir, 'printer.json')
    writeFileSync(fixableFile, '{}', { mode: 0o644 })
    writeFileSync(join(secretsDir, LOCKED_FILE_NAME), '{}', { mode: 0o644 })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    expect(() => makeSecretFolderOwnerOnly(secretsDir)).not.toThrow()

    expect(permissionBits(fixableFile)).toBe(OWNER_ONLY_FILE_MODE)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(LOCKED_FILE_NAME))
    warn.mockRestore()
  })

  it('is logged when the folder cannot be listed, and the app still opens', () => {
    const notAFolder = join(secretsDir, 'keys')
    writeFileSync(notAFolder, '')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    expect(() => makeSecretFolderOwnerOnly(notAFolder)).not.toThrow()

    expect(warn).toHaveBeenCalledWith(expect.stringContaining(notAFolder))
    warn.mockRestore()
  })
})

// Anyone else on the computer who can list the folder learns which secrets exist.
describe('a folder that holds secrets', () => {
  it('is created open to its owner only', () => {
    const secretFolder = ownerOnlyFolder(join(secretsDir, 'keys'))

    expect(permissionBits(secretFolder)).toBe(OWNER_ONLY_FOLDER_MODE)
  })

  it('is closed to everyone else at start when an older app left it open', () => {
    const olderFolder = join(secretsDir, 'keys')
    mkdirSync(olderFolder)
    chmodSync(olderFolder, 0o755)

    makeSecretFolderOwnerOnly(olderFolder)

    expect(permissionBits(olderFolder)).toBe(OWNER_ONLY_FOLDER_MODE)
  })
})
