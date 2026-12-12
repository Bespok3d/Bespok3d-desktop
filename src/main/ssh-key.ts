// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFile } from 'fs/promises'
import { homedir } from 'os'
import { join } from 'path'

import type { PrinterLogin } from './printers/ssh-login'

export type LoginAuth =
  | { password: string }
  | { privateKey: Buffer; passphrase: string | undefined }

const HOME_PREFIX = '~/'

export function expandHomePath(keyPath: string, homeDirectory: string): string {
  if (!keyPath.startsWith(HOME_PREFIX)) return keyPath

  return join(homeDirectory, keyPath.slice(HOME_PREFIX.length))
}

// ssh2 decrypts the key itself while connecting; its parse errors never quote the passphrase.
export async function loginAuth(login: PrinterLogin): Promise<LoginAuth> {
  if (login.access?.loginKind !== 'key') return { password: login.password }
  if (!login.access.keyPath) throw new Error('A key login needs a key file')
  const privateKey = await readFile(expandHomePath(login.access.keyPath, homedir()))

  return { privateKey, passphrase: login.keyPassphrase || undefined }
}
