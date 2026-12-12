// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import type { LoginKind, PrinterAccess, RootEscalation } from '../../../../main/printers/ssh-login'
import { STANDARD_SSH_PORT } from '../../../../main/printers/ports'
import { useAsyncResource } from '../common/hooks/useAsyncResource'
import type { LoginFields } from './login-fields'

export interface LoginFieldEdits {
  user: (user: string) => void
  portText: (portText: string) => void
  loginKind: (loginKind: LoginKind) => void
  keyPath: (keyPath: string) => void
  escalation: (escalation: RootEscalation) => void
  password: (password: string) => void
  keyPassphrase: (keyPassphrase: string) => void
  rootPassword: (rootPassword: string) => void
}

export interface LoginForm {
  fields: LoginFields
  portText: string
  edit: LoginFieldEdits
  // The adapter could not be read, and the user and port still hold the empty user and the standard port.
  explainEmptyLogin: boolean
}

// savedAccess is how this printer logged in last time. It holds no secret, so every secret starts empty.
export function useLoginForm(adapterId: string, savedAccess?: PrinterAccess): LoginForm {
  // The adapter's defaults only fill a field the user has not typed in yet, however late they arrive.
  const [typedUser, setTypedUser] = useState<string | null>(null)
  const [typedPort, setTypedPort] = useState<string | null>(null)
  const [loginKind, setLoginKind] = useState<LoginKind>(savedAccess?.loginKind ?? 'password')
  const [keyPath, setKeyPath] = useState(savedAccess?.keyPath ?? '')
  const [escalation, setEscalation] = useState<RootEscalation>(savedAccess?.escalation ?? 'none')
  const [password, setPassword] = useState('')
  const [keyPassphrase, setKeyPassphrase] = useState('')
  const [rootPassword, setRootPassword] = useState('')
  const adapter = useAsyncResource(() => window.b3d.printers.adapterGet(adapterId), [adapterId])
  // The hook keeps the last adapter while a new one loads or fails, so its defaults count only once read.
  const adapterDefaults = adapter.loading || adapter.error ? undefined : adapter.value?.defaults
  const user = typedUser ?? adapterDefaults?.sshUser ?? ''
  // Until the adapter answers there is no port to show, so the field stays empty and nothing can run on a guess.
  const portText = typedPort ?? (adapter.loading ? '' : String(adapterDefaults?.sshPort ?? STANDARD_SSH_PORT))
  const port = Number(portText)

  return {
    fields: { user, port, loginKind, keyPath, escalation, password, keyPassphrase, rootPassword },
    portText,
    edit: {
      user: setTypedUser, portText: setTypedPort, loginKind: setLoginKind, keyPath: setKeyPath,
      escalation: setEscalation, password: setPassword, keyPassphrase: setKeyPassphrase, rootPassword: setRootPassword,
    },
    explainEmptyLogin: !adapter.loading && !adapterDefaults && user.trim() === '' && port === STANDARD_SSH_PORT,
  }
}
