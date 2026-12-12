// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { safeStorage } from 'electron'
import { join } from 'path'
import { readFileSync, writeFileSync, existsSync, rmSync, readdirSync } from 'fs'
import { userDataPath } from '../app-paths'
import { OWNER_ONLY_FILE_MODE, makeSecretFolderOwnerOnly, ownerOnlyFolder } from '../owner-only-files'
import { ABSENT, UNREADABLE, found } from './secret-store'
import type { SecretRead, SecretStore } from './secret-store'

// The secrets of this Bespok3d version alone, each in its own file under its own userData. safeStorage
// ties the encryption key to the app's name, so Staging cannot read what live wrote, and the reverse.
const ENCRYPTED_EXTENSION = '.enc'
const PLAINTEXT_EXTENSION = '.plain'

function keychainDir(): string {
  return ownerOnlyFolder(userDataPath('keychain'))
}

function encryptedPath(key: string): string {
  return join(keychainDir(), `${key}${ENCRYPTED_EXTENSION}`)
}

function plaintextPath(key: string): string {
  return join(keychainDir(), `${key}${PLAINTEXT_EXTENSION}`)
}

function removeIfPresent(path: string): void {
  if (existsSync(path)) rmSync(path)
}

export function makeKeychainFilesOwnerOnly(): void {
  makeSecretFolderOwnerOnly(userDataPath('keychain'))
}

export function osKeychainEncrypts(): boolean {
  return safeStorage.isEncryptionAvailable()
}

// On a host with no OS keyring (headless Linux, a minimal desktop, a VM with no Secret Service)
// safeStorage.encryptString throws "Encryption is not available". There is no OS-backed store to
// fall back to there, so the token is written as plaintext into the same user-owned userData dir it
// would live in either way. Honest degradation beats blocking the user out of the git host entirely.
function write(key: string, value: string): void {
  if (safeStorage.isEncryptionAvailable()) {
    writeFileSync(encryptedPath(key), safeStorage.encryptString(value), { mode: OWNER_ONLY_FILE_MODE })
    removeIfPresent(plaintextPath(key))

    return
  }
  writeFileSync(plaintextPath(key), Buffer.from(value, 'utf8'), { mode: OWNER_ONLY_FILE_MODE })
  removeIfPresent(encryptedPath(key))
}

// The file is kept when it cannot be decrypted: the user is told to sign in again, and signing in
// writes over it.
function readEncrypted(path: string): SecretRead {
  try {
    return found(safeStorage.decryptString(readFileSync(path)))
  } catch {
    return UNREADABLE
  }
}

function read(key: string): SecretRead {
  if (existsSync(encryptedPath(key))) return readEncrypted(encryptedPath(key))
  if (existsSync(plaintextPath(key))) return found(readFileSync(plaintextPath(key), 'utf8'))

  return ABSENT
}

function remove(key: string): void {
  removeIfPresent(encryptedPath(key))
  removeIfPresent(plaintextPath(key))
}

function keyOfFile(fileName: string): string | null {
  if (fileName.endsWith(ENCRYPTED_EXTENSION)) return fileName.slice(0, -ENCRYPTED_EXTENSION.length)
  if (fileName.endsWith(PLAINTEXT_EXTENSION)) return fileName.slice(0, -PLAINTEXT_EXTENSION.length)

  return null
}

function storedKeys(): string[] {
  const keys = readdirSync(keychainDir()).map(keyOfFile).filter((key): key is string => key !== null)

  return [...new Set(keys)]
}

export const osKeychain: SecretStore = { read, write, remove, storedKeys }
