// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { execFileSync, spawnSync } from 'child_process'
import { randomBytes } from 'crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { utils } from 'ssh2'

// The escalation host: one account per way of becoming root (see the Dockerfile beside this file).
// Nothing secret is baked into the image; every run sets fresh passwords and fresh keys, and the private
// keys live only in a temp directory on the machine running the tests.

export const ESCALATION_HOST_IMAGE = 'bespok3d/escalation-host:latest'

const KEY_CIPHER = 'aes256-ctr'
const KEY_ROUNDS = 16

export interface LoginKeys {
  directory: string
  plainKeyPath: string
  lockedKeyPath: string
  publicKeys: string[]
}

// The quote, dollar, backslash and bang make a secret that breaks any command it is pasted into
// unquoted; the random tail makes it unique, so finding it anywhere is proof it leaked.
export function makeSecret(label: string): string {
  return `${label}'$ "\\!-${randomBytes(8).toString('hex')}`
}

export function startEscalationHost(port: number): string {
  const args = ['run', '-d', '--rm', '-p', `${port}:22`, ESCALATION_HOST_IMAGE]

  return execFileSync('docker', args, { encoding: 'utf8' }).trim()
}

// chpasswd reads the pairs on stdin, so no password reaches a command line or a file on the host.
export function setLoginPasswords(containerId: string, passwordByUser: Record<string, string>): void {
  const pairs = Object.entries(passwordByUser).map(([user, password]) => `${user}:${password}\n`)
  execFileSync('docker', ['exec', '-i', containerId, 'chpasswd'], { input: pairs.join('') })
}

export function authorizeKeys(containerId: string, publicKeys: string[]): void {
  const input = `${publicKeys.join('\n')}\n`
  execFileSync('docker', ['exec', '-i', containerId, 'authorize-keys'], { input })
}

function writePrivateKey(directory: string, fileName: string, privateKey: string): string {
  const keyPath = join(directory, fileName)
  writeFileSync(keyPath, privateKey, { mode: 0o600 })

  return keyPath
}

// Two ed25519 keys: one plain, one locked with the passphrase. Remove `directory` when done.
export function makeLoginKeys(passphrase: string): LoginKeys {
  const directory = mkdtempSync(join(tmpdir(), 'b3d-escalation-keys-'))
  const plainKey = utils.generateKeyPairSync('ed25519', { comment: 'b3d-plain' })
  const lockedKey = utils.generateKeyPairSync('ed25519', {
    comment: 'b3d-locked', passphrase, cipher: KEY_CIPHER, rounds: KEY_ROUNDS,
  })

  return {
    directory,
    plainKeyPath: writePrivateKey(directory, 'plain_ed25519', plainKey.private),
    lockedKeyPath: writePrivateKey(directory, 'locked_ed25519', lockedKey.private),
    publicKeys: [plainKey.public, lockedKey.public],
  }
}

export function removeLoginKeys(keys: LoginKeys): void {
  rmSync(keys.directory, { recursive: true, force: true })
}

export interface HostSearch {
  matchingFiles: string
  grepStatus: number | null
}

// grep exits 1 when nothing matched and 0 when something did; 2 means it could not search, which the
// caller must see as a failure rather than as a clean result. The secret travels as a grep argument
// inside the container process list only for the life of this one grep.
export function hostFilesHolding(containerId: string, secret: string): HostSearch {
  const grepArgs = ['grep', '-rlsF', '-D', 'skip', '--exclude-dir=proc', '--exclude-dir=sys', '--exclude-dir=dev', '-e', secret, '/']
  const search = spawnSync('docker', ['exec', containerId, ...grepArgs], { encoding: 'utf8' })

  return { matchingFiles: search.stdout, grepStatus: search.status }
}

// sshd runs with -e, so its whole log is the container's stderr.
export function hostLog(containerId: string): string {
  const logs = spawnSync('docker', ['logs', containerId], { encoding: 'utf8' })
  if (logs.error) throw logs.error
  if (logs.status !== 0) throw new Error(`docker logs failed: ${logs.stderr}`)

  return `${logs.stdout}${logs.stderr}`
}
