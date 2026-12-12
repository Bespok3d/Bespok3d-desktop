// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi } from 'vitest'
import { mkdtempSync, existsSync, statSync, chmodSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const userDataDir = mkdtempSync(join(tmpdir(), 'b3-keychain-'))

const encryptionState = { available: true }

vi.mock('electron', () => ({
  app: { getPath: () => userDataDir },
  safeStorage: {
    isEncryptionAvailable: () => encryptionState.available,
    encryptString: (value: string) => Buffer.from(`enc:${value}`, 'utf8'),
    decryptString: decryptMockString
  }
}))

import { save, load, clear } from './keychain'
import { makeKeychainFilesOwnerOnly } from './os-keychain'
import { unreadableSecrets } from './unreadable-secrets'

// Like the real keyring, a file this app did not encrypt (another app's key, a damaged file) throws.
function decryptMockString(buffer: Buffer): string {
  const sealed = buffer.toString('utf8')
  if (!sealed.startsWith('enc:')) throw new Error('Error while decrypting the ciphertext provided to safeStorage.decryptString.')

  return sealed.slice('enc:'.length)
}

function encFile(key: string): string {
  return join(userDataDir, 'keychain', `${key}.enc`)
}

function plainFile(key: string): string {
  return join(userDataDir, 'keychain', `${key}.plain`)
}

describe('keychain', () => {
  it('round-trips a secret through the OS keyring when encryption is available', () => {
    encryptionState.available = true
    save('github-token', 'ghp_secret')
    expect(existsSync(encFile('github-token'))).toBe(true)
    expect(existsSync(plainFile('github-token'))).toBe(false)
    expect(load('github-token')).toBe('ghp_secret')
  })

  it('falls back to plaintext when no keyring is available instead of throwing', () => {
    encryptionState.available = false
    expect(() => save('gitea-token', 'pat_secret')).not.toThrow()
    expect(existsSync(plainFile('gitea-token'))).toBe(true)
    expect(existsSync(encFile('gitea-token'))).toBe(false)
    expect(load('gitea-token')).toBe('pat_secret')
  })

  it('clears both representations', () => {
    encryptionState.available = true
    save('to-clear', 'value')
    clear('to-clear')
    expect(existsSync(encFile('to-clear'))).toBe(false)
    expect(existsSync(plainFile('to-clear'))).toBe(false)
    expect(load('to-clear')).toBe(null)
  })
})

// The old code deleted a token it could not decrypt and answered "not signed in", so the user found
// themselves signed out with no word of why.
describe('a saved token that cannot be read', () => {
  it('is kept on disk and reported so the user is told to sign in again', () => {
    encryptionState.available = true
    save('first-token', 'ghp_secret')
    writeFileSync(encFile('broken-token'), 'sealed by another key')

    expect(load('broken-token')).toBe(null)
    expect(existsSync(encFile('broken-token'))).toBe(true)
    expect(unreadableSecrets()).toEqual(['broken-token'])
  })

  it('stops being reported once the user signs in again', () => {
    encryptionState.available = true
    writeFileSync(encFile('stale-token'), 'sealed by another key')
    load('stale-token')
    save('stale-token', 'ghp_fresh')

    expect(unreadableSecrets()).not.toContain('stale-token')
    expect(load('stale-token')).toBe('ghp_fresh')
  })
})

const OWNER_ONLY = 0o600

function permissionBits(filePath: string): number {
  return statSync(filePath).mode & 0o777
}

// The plain file is the git host token itself; the encrypted one is still the token for anyone who
// can run code as this user, but nobody else on the computer should even read it.
describe('the stored git host token is readable only by its owner', () => {
  it('writes the encrypted token owner-only', () => {
    encryptionState.available = true
    save('owner-only-enc', 'ghp_secret')

    expect(permissionBits(encFile('owner-only-enc'))).toBe(OWNER_ONLY)
  })

  it('writes the plain fallback token owner-only', () => {
    encryptionState.available = false
    save('owner-only-plain', 'pat_secret')

    expect(permissionBits(plainFile('owner-only-plain'))).toBe(OWNER_ONLY)
  })

  it('makes a token file an older app left readable by others owner-only at start', () => {
    encryptionState.available = false
    save('older-token', 'pat_secret')
    chmodSync(plainFile('older-token'), 0o644)

    makeKeychainFilesOwnerOnly()

    expect(permissionBits(plainFile('older-token'))).toBe(OWNER_ONLY)
  })
})
