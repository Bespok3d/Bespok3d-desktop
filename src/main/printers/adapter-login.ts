// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PrinterLogin } from './ssh-login'

type AdapterLogin = Pick<PrinterLogin, 'user' | 'password' | 'port'>

// The adapter runs in the sandbox and every root command it sends goes through main's own session.
// It never learns the login kind, the key, the key's passphrase or root's password. The U1 adapter
// reconnects by itself as root, so a root password login still hands it that password; any other
// password opens sudo, so the adapter gets none.
export function adapterLoginOf(login: PrinterLogin): AdapterLogin {
  return { user: login.user, password: adapterPasswordOf(login), port: login.port }
}

function adapterPasswordOf(login: PrinterLogin): string {
  if (login.access === undefined) return login.password
  if (login.access.loginKind === 'password' && login.access.escalation === 'none') return login.password

  return ''
}
