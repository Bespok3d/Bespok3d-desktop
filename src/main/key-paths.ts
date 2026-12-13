// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { join } from 'path'
import { userDataPath } from './app-paths'
import { ownerOnlyFolder } from './owner-only-files'

// Every key the app makes or copies in is named after its fingerprint. An id of any other shape, such
// as one with ../ sent from the window, could reach a file outside the keys folder, so it is refused.
const KEY_ID = /^[0-9A-F]{40}$/

export function keysDir(): string {
  return ownerOnlyFolder(userDataPath('keys'))
}

export function isKeyId(candidate: string): boolean {
  return KEY_ID.test(candidate)
}

function keyFilePath(id: string, extension: string): string {
  if (!isKeyId(id)) throw new Error('Invalid key id')

  return join(keysDir(), `${id}.${extension}`)
}

export function metaPath(id: string): string {
  return keyFilePath(id, 'meta.json')
}

export function privPath(id: string): string {
  return keyFilePath(id, 'priv.asc')
}
