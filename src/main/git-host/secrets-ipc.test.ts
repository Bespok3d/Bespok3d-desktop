// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { BrowserWindow } from 'electron'

const profileDir = mkdtempSync(join(tmpdir(), 'b3-secrets-ipc-'))
const handlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>())
const sentToWindow = vi.hoisted(() => vi.fn())

vi.mock('electron', () => ({
  app: { getPath: () => profileDir },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(`enc:${value}`, 'utf8'),
    decryptString: (buffer: Buffer) => buffer.toString('utf8').slice('enc:'.length)
  }
}))
vi.mock('../app-ipc', () => ({
  handleFromApp: (channel: string, listener: (...args: unknown[]) => unknown) => handlers.set(channel, listener)
}))
vi.mock('./machine-key', () => ({ sharedFileKey: () => Buffer.alloc(32, 7) }))
vi.mock('./index', () => ({
  activeConnector: () => ({ isConnected: async () => load('github-token') !== null }),
  forgetActiveConnector: () => undefined
}))

import { load, save } from './keychain'
import { switchSecretStorage } from './secret-storage-switch'
import { registerSecretHandlers } from './secrets-ipc'

const mainWindow = { isDestroyed: () => false, webContents: { send: sentToWindow } }
registerSecretHandlers(() => mainWindow as unknown as BrowserWindow)

function invoke(channel: string, ...args: unknown[]): unknown {
  return handlers.get(channel)?.({}, ...args)
}

const sharedFile = join(profileDir, 'Bespok3d Shared', 'secrets.json')

function damageSharedFile(): void {
  mkdirSync(join(profileDir, 'Bespok3d Shared'), { recursive: true })
  writeFileSync(sharedFile, '{ not json')
}

// A sealed entry this version cannot open, as one sealed by another version would be: the GitHub
// sign-in's sealed copy, moved under another name, fails to open there.
function addUnopenableEntry(otherVersionKey: string): void {
  const contents = JSON.parse(readFileSync(sharedFile, 'utf8'))
  const entries = { ...contents.entries, [otherVersionKey]: contents.entries['github-token'] }
  writeFileSync(sharedFile, JSON.stringify({ ...contents, entries }))
}

beforeEach(() => {
  switchSecretStorage('keychain')
  rmSync(join(profileDir, 'Bespok3d Shared'), { recursive: true, force: true })
  sentToWindow.mockClear()
})

describe('telling the window about a saved sign-in that cannot be read', () => {
  // A damaged shared file names no secret, so only reading the host's sign-in by name finds it.
  it('reports the sign-in of a damaged shared file', async () => {
    switchSecretStorage('shared-file')
    damageSharedFile()

    expect(await invoke('git-host:unreadableSecrets')).toEqual(['github-token'])
  })

  // The check read every name in the shared file, so a sign-in this version does not use showed up in
  // its bell as one to sign in again for, and signing in again never cleared it.
  it.each(['gitea-token', 'gitlab-token'])('leaves alone the %s sign-in, which this version does not use', async (otherVersionKey) => {
    switchSecretStorage('shared-file')
    save('github-token', 'ghp_live')
    addUnopenableEntry(otherVersionKey)

    expect(await invoke('git-host:unreadableSecrets')).toEqual([])
  })

  it('tells the window when the sign-in breaks and again when the user signs in', async () => {
    switchSecretStorage('shared-file')
    damageSharedFile()
    await invoke('git-host:unreadableSecrets')

    save('github-token', 'ghp_new')

    expect(sentToWindow).toHaveBeenNthCalledWith(1, 'git-host:secrets-unreadable', ['github-token'])
    expect(sentToWindow).toHaveBeenLastCalledWith('git-host:secrets-unreadable', [])
  })

  it('refuses a storage it does not know', () => {
    expect(() => invoke('git-host:setSecretStorage', 'cloud')).toThrow('Unknown sign-in storage: cloud')
  })
})
