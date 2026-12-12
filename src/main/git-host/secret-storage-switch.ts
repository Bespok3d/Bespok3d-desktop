// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { saveSettings } from '../settings'
import { forgetActiveConnector } from './index'
import { forgetRememberedSecrets } from './keychain'
import { sharedFileKey } from './machine-key'
import { osKeychain } from './os-keychain'
import { sharedSecretFile } from './shared-secret-file'
import { secretStorageMode } from './secret-storage-mode'
import type { SecretStorageMode } from './secret-storage-mode'
import { forgetUnreadableSecrets } from './unreadable-secrets'
import type { SecretStore } from './secret-store'

type CarriedSecret = [key: string, value: string]

function readableSecrets(store: SecretStore): CarriedSecret[] {
  return store.storedKeys().flatMap((key): CarriedSecret[] => {
    const secretRead = store.read(key)

    return secretRead.kind === 'found' ? [[key, secretRead.value]] : []
  })
}

// A sign-in another Bespok3d version already keeps in the shared file stays as it is, so turning the
// option on here never signs that version out. The keychain copies are removed only once the file
// holds them, so the sign-in lives in one place.
function moveToSharedFile(): void {
  sharedFileKey()
  readableSecrets(osKeychain)
    .filter(([key]) => sharedSecretFile.read(key).kind !== 'found')
    .forEach(([key, value]) => sharedSecretFile.write(key, value))
  saveSettings({ secretStorage: 'shared-file' })
  osKeychain.storedKeys().forEach((key) => osKeychain.remove(key))
}

// The shared file is kept: other Bespok3d versions may still read it.
function moveToKeychain(): void {
  readableSecrets(sharedSecretFile).forEach(([key, value]) => osKeychain.write(key, value))
  saveSettings({ secretStorage: 'keychain' })
}

// When a copy fails (this computer does not tell its id, the disk is full) the mode is not changed,
// so the sign-in stays where it was.
export function switchSecretStorage(mode: SecretStorageMode): SecretStorageMode {
  if (mode === secretStorageMode()) return mode
  if (mode === 'shared-file') moveToSharedFile()
  else moveToKeychain()
  forgetRememberedSecrets()
  forgetUnreadableSecrets()
  forgetActiveConnector()

  return mode
}
