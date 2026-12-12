// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// How the app logs in to a printer and becomes root there. Kept free of imports on purpose: the
// renderer builds the same shapes in its login form.

export type LoginKind = 'password' | 'key'

// How a printer whose login is not root runs root commands: it does not need to (the login is root),
// through sudo, or through `su -` with root's own password.
export type RootEscalation = 'none' | 'sudo' | 'su'

// What the printer record keeps about the login. Never a secret: the passwords and the key's
// passphrase are typed for each operation and live only in memory.
export interface PrinterAccess {
  loginKind: LoginKind
  // The private key file on this computer, for a key login.
  keyPath?: string
  escalation: RootEscalation
}

// Everything one operation needs to log in. `password` is the login user's own password: the SSH
// password for a password login, and the password sudo asks for. A printer with no `access` logs in
// with a password and its login is root, which is how every printer logged in before logins had a kind.
export interface PrinterLogin {
  user: string
  password: string
  port: number
  access?: PrinterAccess
  keyPassphrase?: string
  rootPassword?: string
}
