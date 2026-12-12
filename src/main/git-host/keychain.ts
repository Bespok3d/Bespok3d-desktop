// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { osKeychain, osKeychainEncrypts } from './os-keychain'
import { sharedSecretFile } from './shared-secret-file'
import { secretStorageMode, storeFor } from './secret-storage-mode'
import { markReadable, markUnreadable } from './unreadable-secrets'
import type { SecretRead } from './secret-store'

// Secrets read from the system keychain are cached for the process lifetime. Each
// safeStorage.decryptString is a macOS keychain access (a system prompt until the user allows it), and
// several call sites read the same token on startup; without this cache the user is hit with a stack
// of prompts. The shared file is read each time, because another Bespok3d version may have written it.
const decryptedCache = new Map<string, string | null>()

function usesSharedFile(): boolean {
  return secretStorageMode() === 'shared-file'
}

function recordedValue(key: string, secretRead: SecretRead): string | null {
  if (secretRead.kind === 'unreadable') {
    markUnreadable(key)

    return null
  }
  markReadable(key)

  return secretRead.kind === 'found' ? secretRead.value : null
}

export function encryptionAvailable(): boolean {
  return usesSharedFile() || osKeychainEncrypts()
}

export function save(key: string, value: string): void {
  storeFor(secretStorageMode()).write(key, value)
  markReadable(key)
  decryptedCache.set(key, value)
}

export function load(key: string): string | null {
  if (usesSharedFile()) return recordedValue(key, sharedSecretFile.read(key))
  if (decryptedCache.has(key)) return decryptedCache.get(key) ?? null
  const value = recordedValue(key, osKeychain.read(key))
  decryptedCache.set(key, value)

  return value
}

export function clear(key: string): void {
  storeFor(secretStorageMode()).remove(key)
  markReadable(key)
  decryptedCache.set(key, null)
}

export function forgetRememberedSecrets(): void {
  decryptedCache.clear()
}
