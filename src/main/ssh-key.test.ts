// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

import { utils } from 'ssh2'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { PrinterLogin } from './printers/ssh-login'
import { connect } from './ssh'
import { expandHomePath, loginAuth } from './ssh-key'

const fakeHome = vi.hoisted(() => ({ directory: '' }))

vi.mock('os', async (importOriginal) => {
  const actualOs = await importOriginal<typeof import('os')>()

  return { ...actualOs, homedir: () => fakeHome.directory }
})

const KEY_PASSPHRASE = 'key-passphrase-1'
const SSH2_DEFAULT_KEY_ROUNDS = 16
const KEY_LOGIN: PrinterLogin = {
  user: 'pi', password: '', port: 22, keyPassphrase: KEY_PASSPHRASE,
  access: { loginKind: 'key', keyPath: '~/.ssh/printer_key', escalation: 'none' },
}

afterEach(() => {
  if (fakeHome.directory) rmSync(fakeHome.directory, { recursive: true, force: true })
  fakeHome.directory = ''
})

function writeKeyInFakeHome(): Buffer {
  const { private: privateKey } = utils.generateKeyPairSync('ed25519', {
    passphrase: KEY_PASSPHRASE, cipher: 'aes256-ctr', rounds: SSH2_DEFAULT_KEY_ROUNDS,
  })
  fakeHome.directory = mkdtempSync(join(tmpdir(), 'b3d-home-'))
  mkdirSync(join(fakeHome.directory, '.ssh'))
  writeFileSync(join(fakeHome.directory, '.ssh', 'printer_key'), privateKey)

  return Buffer.from(privateKey)
}

describe('expandHomePath', () => {
  it('expands a path under the home folder and leaves others alone', () => {
    expect(expandHomePath('~/.ssh/id_ed25519', '/Users/me')).toBe('/Users/me/.ssh/id_ed25519')
    expect(expandHomePath('/keys/id', '/Users/me')).toBe('/keys/id')
    expect(expandHomePath('~other/id', '/Users/me')).toBe('~other/id')
  })
})

describe('loginAuth', () => {
  it('keeps the password for a password login', async () => {
    expect(await loginAuth({ user: 'root', password: 'snapmaker', port: 22 })).toEqual({ password: 'snapmaker' })
  })

  it('needs a key file for a key login', async () => {
    const noKeyFile: PrinterLogin = { ...KEY_LOGIN, access: { loginKind: 'key', escalation: 'none' } }

    await expect(loginAuth(noKeyFile)).rejects.toThrow('A key login needs a key file')
  })

  it('reads the key from the home folder and passes the passphrase', async () => {
    const privateKey = writeKeyInFakeHome()

    expect(await loginAuth(KEY_LOGIN)).toEqual({ privateKey, passphrase: KEY_PASSPHRASE })
  })

  it('passes no passphrase when none was given', async () => {
    writeKeyInFakeHome()

    expect(await loginAuth({ ...KEY_LOGIN, keyPassphrase: '' })).toMatchObject({ passphrase: undefined })
  })
})

// The key is decrypted before any socket opens, so these never touch the network.
describe('connect with a key that does not open', () => {
  it('fails on a wrong passphrase without quoting it', async () => {
    writeKeyInFakeHome()
    const wrongPassphrase = 'wrong-passphrase-2'
    const failure = await connect({ ...KEY_LOGIN, keyPassphrase: wrongPassphrase, host: '127.0.0.1' })
      .catch((connectError: Error) => connectError)

    expect(failure).toBeInstanceOf(Error)
    expect((failure as Error).message).toMatch(/^Cannot parse privateKey: /)
    expect((failure as Error).message).not.toContain(wrongPassphrase)
  })

  it('fails when an encrypted key gets no passphrase', async () => {
    writeKeyInFakeHome()

    await expect(connect({ ...KEY_LOGIN, keyPassphrase: undefined, host: '127.0.0.1' }))
      .rejects.toThrow('Encrypted private OpenSSH key detected, but no passphrase given')
  })
})
