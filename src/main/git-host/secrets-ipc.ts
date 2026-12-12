// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowserWindow } from 'electron'
import { handleFromApp } from '../app-ipc'
import { activeConnector } from './index'
import { load } from './keychain'
import { isSecretStorageMode, secretStorageMode, storeFor } from './secret-storage-mode'
import { switchSecretStorage } from './secret-storage-switch'
import type { SecretStorageMode } from './secret-storage-mode'
import { onUnreadableSecretsChange, unreadableSecrets } from './unreadable-secrets'

// Every saved secret is read once, so one that cannot be read is known before anything asks for it.
// The sign-in of the active host is read by name as well: a damaged shared file names no secret.
async function checkedUnreadableSecrets(): Promise<string[]> {
  storeFor(secretStorageMode()).storedKeys().forEach((key) => load(key))
  await activeConnector().isConnected()

  return unreadableSecrets()
}

function setSecretStorage(mode: unknown): SecretStorageMode {
  if (!isSecretStorageMode(mode)) throw new Error(`Unknown sign-in storage: ${String(mode)}`)

  return switchSecretStorage(mode)
}

function tellWindow(getMainWindow: () => BrowserWindow, unreadableKeys: string[]): void {
  const win = getMainWindow()
  if (win && !win.isDestroyed()) win.webContents.send('git-host:secrets-unreadable', unreadableKeys)
}

export function registerSecretHandlers(getMainWindow: () => BrowserWindow): void {
  handleFromApp('git-host:unreadableSecrets', () => checkedUnreadableSecrets())
  handleFromApp('git-host:secretStorage', () => secretStorageMode())
  handleFromApp('git-host:setSecretStorage', (_event, mode: unknown) => setSecretStorage(mode))
  onUnreadableSecretsChange((unreadableKeys) => tellWindow(getMainWindow, unreadableKeys))
}
