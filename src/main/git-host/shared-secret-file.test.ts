// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const appDataDir = mkdtempSync(join(tmpdir(), 'b3-shared-secrets-'))
const machine = { key: Buffer.alloc(32, 1), failure: null as Error | null }

vi.mock('electron', () => ({ app: { getPath: () => appDataDir } }))
vi.mock('./machine-key', () => ({ sharedFileKey: machineKeyOrFailure }))

import { sharedSecretFile } from './shared-secret-file'

function machineKeyOrFailure(): Buffer {
  if (machine.failure) throw machine.failure

  return machine.key
}

const sharedFolder = join(appDataDir, 'Bespok3d Shared')
const sharedFile = join(sharedFolder, 'secrets.json')

function permissionBits(path: string): number {
  return statSync(path).mode & 0o777
}

function fileEntries(): Record<string, unknown> {
  return JSON.parse(readFileSync(sharedFile, 'utf8')).entries
}

beforeEach(() => {
  machine.key = Buffer.alloc(32, 1)
  machine.failure = null
  rmSync(sharedFolder, { recursive: true, force: true })
})

describe('the sign-in file every Bespok3d version shares', () => {
  it('reads back what was written, and nothing for a name never written', () => {
    sharedSecretFile.write('github-token', 'ghp_secret')

    expect(sharedSecretFile.read('github-token')).toEqual({ kind: 'found', value: 'ghp_secret' })
    expect(sharedSecretFile.read('gitea-token')).toEqual({ kind: 'absent' })
    expect(sharedSecretFile.storedKeys()).toEqual(['github-token'])
  })

  it('never holds the secret in clear, and only its owner can open the file or its folder', () => {
    sharedSecretFile.write('github-token', 'ghp_secret')

    expect(readFileSync(sharedFile, 'utf8')).not.toContain('ghp_secret')
    expect(permissionBits(sharedFile)).toBe(0o600)
    expect(permissionBits(sharedFolder)).toBe(0o700)
  })

  it('keeps the other secrets when one is written or removed', () => {
    sharedSecretFile.write('github-token', 'ghp_secret')
    sharedSecretFile.write('gitea-token', 'pat_secret')
    sharedSecretFile.remove('github-token')

    expect(sharedSecretFile.read('github-token')).toEqual({ kind: 'absent' })
    expect(sharedSecretFile.read('gitea-token')).toEqual({ kind: 'found', value: 'pat_secret' })
  })

  it('cannot be opened with the key of another computer or user', () => {
    sharedSecretFile.write('github-token', 'ghp_secret')
    machine.key = Buffer.alloc(32, 2)

    expect(sharedSecretFile.read('github-token')).toEqual({ kind: 'unreadable' })
  })

  it('refuses a secret moved under another name', () => {
    sharedSecretFile.write('github-token', 'ghp_secret')
    const entries = fileEntries()
    writeFileSync(sharedFile, JSON.stringify({ version: 1, entries: { 'gitea-token': entries['github-token'] } }))

    expect(sharedSecretFile.read('gitea-token')).toEqual({ kind: 'unreadable' })
  })
})

describe('a shared sign-in file that cannot be read', () => {
  it('counts every secret as unreadable when the file is damaged, and lists none', () => {
    sharedSecretFile.write('github-token', 'ghp_secret')
    writeFileSync(sharedFile, '{"version": 1, "entr')

    expect(sharedSecretFile.read('github-token')).toEqual({ kind: 'unreadable' })
    expect(sharedSecretFile.storedKeys()).toEqual([])
  })

  it('counts every secret as unreadable when the file is of an unknown format', () => {
    sharedSecretFile.write('github-token', 'ghp_secret')
    writeFileSync(sharedFile, JSON.stringify({ version: 'two', entries: {} }))

    expect(sharedSecretFile.read('github-token')).toEqual({ kind: 'unreadable' })
  })

  it('clears a damaged file when the sign-in is removed', () => {
    sharedSecretFile.write('github-token', 'ghp_secret')
    writeFileSync(sharedFile, '{"version": 1, "entr')

    sharedSecretFile.remove('github-token')

    expect(sharedSecretFile.read('github-token')).toEqual({ kind: 'absent' })
  })

  it('says the key could not be worked out instead of calling the secret broken', () => {
    sharedSecretFile.write('github-token', 'ghp_secret')
    machine.failure = new Error('no machine id')

    expect(() => sharedSecretFile.read('github-token')).toThrow('no machine id')
  })
})

describe('a shared sign-in file saved by a newer Bespok3d version', () => {
  const newerFile = JSON.stringify({ version: 2, entries: { 'gitea-token': 'kept for the newer version' } })

  it('is read as unreadable and never overwritten', () => {
    mkdirSync(sharedFolder, { recursive: true })
    writeFileSync(sharedFile, newerFile)

    expect(sharedSecretFile.read('github-token')).toEqual({ kind: 'unreadable' })
    expect(() => sharedSecretFile.write('github-token', 'ghp_secret')).toThrow('newer Bespok3d version')
    expect(() => sharedSecretFile.remove('gitea-token')).toThrow('newer Bespok3d version')
    expect(readFileSync(sharedFile, 'utf8')).toBe(newerFile)
  })
})

describe('a shared sign-in file that cannot be saved', () => {
  it('leaves no half-written copy behind', () => {
    mkdirSync(join(sharedFile, 'blocker'), { recursive: true })

    expect(() => sharedSecretFile.write('github-token', 'ghp_secret')).toThrow()
    expect(readdirSync(sharedFolder)).toEqual(['secrets.json'])
  })
})
