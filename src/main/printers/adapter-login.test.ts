// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { adapterLoginOf } from './adapter-login'
import type { RootEscalation } from './ssh-login'

const LOGIN_SECRETS = { keyPassphrase: 'fixture-passphrase', rootPassword: 'fixture-root-password' }

function passwordLoginWith(escalation: RootEscalation) {
  return { user: 'fixture-user', password: 'fixture-user-password', port: 2222, access: { loginKind: 'password' as const, escalation }, ...LOGIN_SECRETS }
}

describe('adapterLoginOf', () => {
  it('keeps the root password of a printer that logs in as root by password', () => {
    expect(adapterLoginOf({ user: 'root', password: 'fixture-root-password', port: 22 })).toStrictEqual({ user: 'root', password: 'fixture-root-password', port: 22 })
    expect(adapterLoginOf(passwordLoginWith('none'))).toStrictEqual({ user: 'fixture-user', password: 'fixture-user-password', port: 2222 })
  })

  it('never hands over the password sudo asks for', () => {
    expect(adapterLoginOf(passwordLoginWith('sudo'))).toStrictEqual({ user: 'fixture-user', password: '', port: 2222 })
  })

  it('keeps only the user and port of a key login with su', () => {
    const keyLogin = {
      user: 'fixture-user', password: 'fixture-user-password', port: 2222,
      access: { loginKind: 'key' as const, keyPath: '/fixture/id_ed25519', escalation: 'su' as const }, ...LOGIN_SECRETS,
    }

    expect(adapterLoginOf(keyLogin)).toStrictEqual({ user: 'fixture-user', password: '', port: 2222 })
  })
})
