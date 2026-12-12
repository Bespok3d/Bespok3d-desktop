// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

// The saved secrets that are there but could not be read, so the window can tell the user to sign in
// again. A secret leaves the list once it is read, saved again or removed.
type UnreadableListener = (unreadableKeys: string[]) => void

const unreadableKeys = new Set<string>()
const listeners = new Set<UnreadableListener>()

function announce(): void {
  const keys = [...unreadableKeys]
  listeners.forEach((listener) => listener(keys))
}

export function unreadableSecrets(): string[] {
  return [...unreadableKeys]
}

export function markUnreadable(key: string): void {
  if (unreadableKeys.has(key)) return
  unreadableKeys.add(key)
  announce()
}

export function markReadable(key: string): void {
  if (!unreadableKeys.delete(key)) return
  announce()
}

export function forgetUnreadableSecrets(): void {
  if (unreadableKeys.size === 0) return
  unreadableKeys.clear()
  announce()
}

export function onUnreadableSecretsChange(listener: UnreadableListener): () => void {
  listeners.add(listener)

  return () => listeners.delete(listener)
}
