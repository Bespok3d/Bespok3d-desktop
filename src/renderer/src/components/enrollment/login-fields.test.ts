// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { canStartWith, loginOfFields, passwordRole, sameLogin, type LoginFields } from './login-fields'

function typedFields(edits: Partial<LoginFields> = {}): LoginFields {
  return {
    user: 'owner', port: 22, loginKind: 'password', keyPath: '', escalation: 'none',
    password: 'login-secret', keyPassphrase: 'key-secret', rootPassword: 'root-secret',
    ...edits,
  }
}

describe('passwordRole', () => {
  it('uses the password to log in on a password login', () => {
    expect(passwordRole('password', 'none')).toBe('login')
    expect(passwordRole('password', 'su')).toBe('login')
  })

  it('uses the password only for sudo on a key login', () => {
    expect(passwordRole('key', 'sudo')).toBe('sudo')
    expect(passwordRole('key', 'none')).toBe('unused')
    expect(passwordRole('key', 'su')).toBe('unused')
  })
})

describe('loginOfFields', () => {
  it('sends a password login with its access and no key or root secret', () => {
    expect(loginOfFields(typedFields())).toEqual({
      user: 'owner', password: 'login-secret', port: 22,
      access: { loginKind: 'password', escalation: 'none' },
    })
  })

  it('sends a key login with the trimmed key path and the passphrase, and no unused password', () => {
    var login = loginOfFields(typedFields({ loginKind: 'key', keyPath: '  /keys/printer  ', escalation: 'none' }))
    expect(login).toEqual({
      user: 'owner', password: '', port: 22, keyPassphrase: 'key-secret',
      access: { loginKind: 'key', keyPath: '/keys/printer', escalation: 'none' },
    })
  })

  it('sends the password for sudo on a key login', () => {
    var login = loginOfFields(typedFields({ loginKind: 'key', keyPath: '/keys/printer', escalation: 'sudo' }))
    expect(login.password).toBe('login-secret')
    expect(login.access).toEqual({ loginKind: 'key', keyPath: '/keys/printer', escalation: 'sudo' })
  })

  it('sends the root password only for su -', () => {
    expect(loginOfFields(typedFields({ escalation: 'su' })).rootPassword).toBe('root-secret')
    expect(loginOfFields(typedFields({ escalation: 'sudo' })).rootPassword).toBeUndefined()
  })
})

describe('canStartWith', () => {
  it('starts a password login once user, port and password are there', () => {
    expect(canStartWith(typedFields())).toBe(true)
    expect(canStartWith(typedFields({ password: '' }))).toBe(false)
    expect(canStartWith(typedFields({ user: '  ' }))).toBe(false)
    expect(canStartWith(typedFields({ port: 70000 }))).toBe(false)
    expect(canStartWith(typedFields({ port: Number.NaN }))).toBe(false)
  })

  it('starts a key login without a password but never without a key file', () => {
    expect(canStartWith(typedFields({ loginKind: 'key', keyPath: '/keys/printer', password: '' }))).toBe(true)
    expect(canStartWith(typedFields({ loginKind: 'key', keyPath: '  ' }))).toBe(false)
  })

  it('starts sudo without a password but never su - without the root password', () => {
    expect(canStartWith(typedFields({ loginKind: 'key', keyPath: '/keys/printer', escalation: 'sudo', password: '' }))).toBe(true)
    expect(canStartWith(typedFields({ escalation: 'su', rootPassword: '' }))).toBe(false)
    expect(canStartWith(typedFields({ escalation: 'su' }))).toBe(true)
  })
})

describe('sameLogin', () => {
  it('matches only the very login that was tested', () => {
    var tested = loginOfFields(typedFields())
    expect(sameLogin(tested, loginOfFields(typedFields()))).toBe(true)
    expect(sameLogin(tested, loginOfFields(typedFields({ escalation: 'sudo' })))).toBe(false)
    expect(sameLogin(tested, loginOfFields(typedFields({ password: 'other-secret' })))).toBe(false)
    expect(sameLogin(undefined, tested)).toBe(false)
  })
})
