// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

// What reading a saved secret found. A secret that is there but cannot be read is kept apart from one
// that was never saved, so the user is told to sign in again instead of finding themselves signed out.
export type SecretRead = { kind: 'absent' } | { kind: 'found'; value: string } | { kind: 'unreadable' }

// One place the git host sign-in can be kept: the system keychain of this Bespok3d version, or the
// encrypted file every Bespok3d version on the computer shares.
export interface SecretStore {
  read(key: string): SecretRead
  write(key: string, value: string): void
  remove(key: string): void
  storedKeys(): string[]
}

export const ABSENT: SecretRead = { kind: 'absent' }
export const UNREADABLE: SecretRead = { kind: 'unreadable' }

export function found(value: string): SecretRead {
  return { kind: 'found', value }
}
