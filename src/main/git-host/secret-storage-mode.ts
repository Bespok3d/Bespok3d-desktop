// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { loadSettings } from '../settings'
import type { AppSettings } from '../settings'
import { osKeychain } from './os-keychain'
import { sharedSecretFile } from './shared-secret-file'
import type { SecretStore } from './secret-store'

export type SecretStorageMode = NonNullable<AppSettings['secretStorage']>

const SECRET_STORAGE_MODES: readonly SecretStorageMode[] = ['keychain', 'shared-file']

export function isSecretStorageMode(candidate: unknown): candidate is SecretStorageMode {
  return SECRET_STORAGE_MODES.some((mode) => mode === candidate)
}

export function secretStorageMode(): SecretStorageMode {
  return loadSettings().secretStorage ?? 'keychain'
}

export function storeFor(mode: SecretStorageMode): SecretStore {
  return mode === 'shared-file' ? sharedSecretFile : osKeychain
}
