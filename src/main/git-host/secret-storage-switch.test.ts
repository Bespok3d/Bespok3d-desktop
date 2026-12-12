// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const profileDir = mkdtempSync(join(tmpdir(), 'b3-secret-storage-'))
const machine = { knowsItsId: true }

vi.mock('electron', () => ({
  app: { getPath: () => profileDir },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(`enc:${value}`, 'utf8'),
    decryptString: (buffer: Buffer) => buffer.toString('utf8').slice('enc:'.length)
  }
}))
vi.mock('./machine-key', () => ({ sharedFileKey: sharedFileKeyMock }))

import { activeConnector } from './index'
import { load, save } from './keychain'
import { osKeychain } from './os-keychain'
import { sharedSecretFile } from './shared-secret-file'
import { secretStorageMode } from './secret-storage-mode'
import { switchSecretStorage } from './secret-storage-switch'

function sharedFileKeyMock(): Buffer {
  if (!machine.knowsItsId) throw new Error('This computer does not tell its id, so the shared sign-in file cannot be used')

  return Buffer.alloc(32, 7)
}

beforeEach(() => {
  machine.knowsItsId = true
  switchSecretStorage('keychain')
  rmSync(join(profileDir, 'Bespok3d Shared'), { recursive: true, force: true })
  osKeychain.storedKeys().forEach((key) => osKeychain.remove(key))
})

describe('choosing where the git host sign-in is kept', () => {
  it('moves the sign-in into the shared file and out of the keychain', () => {
    save('github-token', 'ghp_live')

    switchSecretStorage('shared-file')

    expect(secretStorageMode()).toBe('shared-file')
    expect(sharedSecretFile.read('github-token')).toEqual({ kind: 'found', value: 'ghp_live' })
    expect(osKeychain.storedKeys()).toEqual([])
    expect(load('github-token')).toBe('ghp_live')
  })

  it('keeps the sign-in another Bespok3d version already shares', () => {
    sharedSecretFile.write('github-token', 'ghp_staging')
    save('github-token', 'ghp_live')

    switchSecretStorage('shared-file')

    expect(load('github-token')).toBe('ghp_staging')
  })

  it('brings the sign-in back to the keychain and leaves the shared file for the other versions', () => {
    switchSecretStorage('shared-file')
    save('github-token', 'ghp_shared')

    switchSecretStorage('keychain')

    expect(osKeychain.read('github-token')).toEqual({ kind: 'found', value: 'ghp_shared' })
    expect(sharedSecretFile.read('github-token')).toEqual({ kind: 'found', value: 'ghp_shared' })
    expect(load('github-token')).toBe('ghp_shared')
  })

  it('forgets the account it knew, so the sign-in found in the new place is the one shown', () => {
    const connectorBeforeSwitch = activeConnector()

    switchSecretStorage('shared-file')

    expect(activeConnector()).not.toBe(connectorBeforeSwitch)
  })

  it('stays on the keychain with the sign-in in place when this computer does not tell its id', () => {
    save('github-token', 'ghp_live')
    machine.knowsItsId = false

    expect(() => switchSecretStorage('shared-file')).toThrow('does not tell its id')
    expect(secretStorageMode()).toBe('keychain')
    expect(load('github-token')).toBe('ghp_live')
  })
})
