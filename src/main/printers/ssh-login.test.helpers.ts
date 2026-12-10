// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PrinterLogin } from './ssh-login'

export const ROOT_PASSWORD_LOGIN: PrinterLogin = { user: 'root', password: 'example', port: 22 }

export const KEY_LOGIN_WITH_SU: PrinterLogin = {
  user: 'pi', password: '', port: 2222, keyPassphrase: 'key-passphrase', rootPassword: 'root-password',
  access: { loginKind: 'key', keyPath: '/Users/owner/.ssh/id_ed25519', escalation: 'su' },
}
