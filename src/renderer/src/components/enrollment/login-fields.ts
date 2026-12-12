// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { LoginKind, PrinterAccess, PrinterLogin, RootEscalation } from '../../../../main/printers/ssh-login'

// What the user typed into the login form. The secrets stay here, in memory, for one operation only.
export interface LoginFields {
  user: string
  port: number
  loginKind: LoginKind
  keyPath: string
  escalation: RootEscalation
  password: string
  keyPassphrase: string
  rootPassword: string
}

// What the login user's own password is for: the SSH login itself, only sudo on a key login, or nothing.
export type PasswordRole = 'login' | 'sudo' | 'unused'

export const HIGHEST_PORT = 65535

export function passwordRole(loginKind: LoginKind, escalation: RootEscalation): PasswordRole {
  if (loginKind === 'password') return 'login'

  return escalation === 'sudo' ? 'sudo' : 'unused'
}

function isPortNumber(port: number): boolean {
  return Number.isInteger(port) && port >= 1 && port <= HIGHEST_PORT
}

function accessOfFields(fields: LoginFields): PrinterAccess {
  if (fields.loginKind === 'password') return { loginKind: 'password', escalation: fields.escalation }

  return { loginKind: 'key', keyPath: fields.keyPath.trim(), escalation: fields.escalation }
}

// A field the chosen login does not show is never sent, so a secret typed before switching stays home.
export function loginOfFields(fields: LoginFields): PrinterLogin {
  const usesPassword = passwordRole(fields.loginKind, fields.escalation) !== 'unused'

  return {
    user: fields.user,
    password: usesPassword ? fields.password : '',
    port: fields.port,
    access: accessOfFields(fields),
    keyPassphrase: fields.loginKind === 'key' ? fields.keyPassphrase : undefined,
    rootPassword: fields.escalation === 'su' ? fields.rootPassword : undefined,
  }
}

// sudo may need no password at all (the owner can allow it without one), so only `su -` demands a secret.
function hasWhatTheLoginNeeds(fields: LoginFields): boolean {
  if (fields.loginKind === 'password' && fields.password === '') return false
  if (fields.loginKind === 'key' && fields.keyPath.trim() === '') return false

  return fields.escalation !== 'su' || fields.rootPassword !== ''
}

export function canStartWith(fields: LoginFields): boolean {
  return fields.user.trim() !== '' && isPortNumber(fields.port) && hasWhatTheLoginNeeds(fields)
}

// Both logins come from loginOfFields, so their keys are in the same order and the text compares every field.
export function sameLogin(tried: PrinterLogin | undefined, login: PrinterLogin): boolean {
  return tried !== undefined && JSON.stringify(tried) === JSON.stringify(login)
}
