// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useId, useRef } from 'react'
import type { LoginKind, PrinterAccess, PrinterLogin, RootEscalation } from '../../../../main/printers/ssh-login'
import { IconCheck, IconAlert } from '../../design-system/icons'
import { Button } from '../common/Button'
import { Segmented } from '../common/Segmented'
import { useI18n } from '../../i18n/context'
import { mainProcessMessage } from '../../utils/errorMessage'
import { failureInUserWords } from '../../utils/knownFailures'
import { STANDARD_SSH_PORT } from '../../../../main/printers/ports'
import { HIGHEST_PORT, canStartWith, loginOfFields, passwordRole, sameLogin } from './login-fields'
import { useLoginForm, type LoginForm } from './useLoginForm'
import './enrollment.css'

interface CredentialsFormProps {
  printerId: string
  ip: string
  adapterId: string
  // How this printer logged in last time, so the form opens on the same kind of login.
  savedAccess?: PrinterAccess
  actionLabel?: string
  onStart: (login: PrinterLogin) => void
  onCancel: () => void
}

// A check keeps the login it tried, so its answer shows only while the fields still hold that login.
interface CheckState {
  status: 'idle' | 'checking' | 'ok' | 'err'
  failure?: string
  tried?: PrinterLogin
}

interface PickerOption<Choice extends string> { value: Choice; label: string }

const NO_CHECK: CheckState = { status: 'idle' }

function checkOfLogin(check: CheckState, login: PrinterLogin): CheckState {
  return sameLogin(check.tried, login) ? check : NO_CHECK
}

function SecretField({ label, value, onChange, autoFocus = false }: { label: string; value: string; onChange: (value: string) => void; autoFocus?: boolean }) {
  const fieldId = useId()

  return (
    <div className="enroll-field">
      <label htmlFor={fieldId}>{label}</label>
      <input id={fieldId} type="password" value={value} onChange={(event) => onChange(event.target.value)} autoFocus={autoFocus} />
    </div>
  )
}

function PickerField<Choice extends string>({ heading, value, options, onChange }: { heading: string; value: Choice; options: PickerOption<Choice>[]; onChange: (value: Choice) => void }) {
  const headingId = useId()

  return (
    <div className="enroll-field" role="group" aria-labelledby={headingId}>
      <span id={headingId} className="enroll-field-heading">{heading}</span>
      <Segmented value={value} options={options} onChange={onChange} />
    </div>
  )
}

function KeyFileFields({ form, onBrowse }: { form: LoginForm; onBrowse: () => void }) {
  const { t } = useI18n()
  const fieldId = useId()

  return (
    <>
      <div className="enroll-field">
        <label htmlFor={fieldId}>{t('enroll.creds.key_path')}</label>
        <div className="u-row u-gap-3">
          <input id={fieldId} className="u-flex-1" type="text" value={form.fields.keyPath} onChange={(event) => form.edit.keyPath(event.target.value)} autoFocus />
          <Button variant="outline" size="sm" onClick={onBrowse}>{t('enroll.creds.browse')}</Button>
        </div>
      </div>
      <SecretField label={t('enroll.creds.key_passphrase')} value={form.fields.keyPassphrase} onChange={form.edit.keyPassphrase} />
    </>
  )
}

function LoginKindFields({ form, onBrowse }: { form: LoginForm; onBrowse: () => void }) {
  const { t } = useI18n()
  const kinds: PickerOption<LoginKind>[] = [
    { value: 'password', label: t('enroll.creds.kind_password') },
    { value: 'key', label: t('enroll.creds.kind_key') },
  ]

  return (
    <>
      <PickerField heading={t('enroll.creds.login_kind')} value={form.fields.loginKind} options={kinds} onChange={form.edit.loginKind} />
      {form.fields.loginKind === 'key' && <KeyFileFields form={form} onBrowse={onBrowse} />}
      {form.fields.loginKind === 'password' && <SecretField label={t('enroll.creds.password')} value={form.fields.password} onChange={form.edit.password} autoFocus />}
    </>
  )
}

function UserAndPortFields({ form }: { form: LoginForm }) {
  const { t } = useI18n()
  const fieldId = useId()

  return (
    <div className="enroll-row-fields">
      <div className="enroll-field">
        <label htmlFor={`${fieldId}-user`}>{t('enroll.creds.user')}</label>
        <input id={`${fieldId}-user`} type="text" value={form.fields.user} onChange={(event) => form.edit.user(event.target.value)} />
      </div>
      <div className="enroll-field">
        <label htmlFor={`${fieldId}-port`}>{t('enroll.creds.port')}</label>
        <input id={`${fieldId}-port`} type="number" value={form.portText} onChange={(event) => form.edit.portText(event.target.value)} min={1} max={HIGHEST_PORT} />
      </div>
    </div>
  )
}

// On a password login the password field above already serves sudo, so only a key login asks for it here.
function EscalationFields({ form }: { form: LoginForm }) {
  const { t } = useI18n()
  const { loginKind, escalation } = form.fields
  const escalations: PickerOption<RootEscalation>[] = [
    { value: 'none', label: t('enroll.creds.escalation_none') },
    { value: 'sudo', label: t('enroll.creds.escalation_sudo') },
    { value: 'su', label: t('enroll.creds.escalation_su') },
  ]

  return (
    <>
      <PickerField heading={t('enroll.creds.escalation')} value={escalation} options={escalations} onChange={form.edit.escalation} />
      {passwordRole(loginKind, escalation) === 'sudo' && <SecretField label={t('enroll.creds.sudo_password')} value={form.fields.password} onChange={form.edit.password} />}
      {escalation === 'su' && <SecretField label={t('enroll.creds.root_password')} value={form.fields.rootPassword} onChange={form.edit.rootPassword} />}
    </>
  )
}

function ConnectionTest({ check, canStart, onTest }: { check: CheckState; canStart: boolean; onTest: () => void }) {
  const { t } = useI18n()

  return (
    <div className="u-row u-gap-3">
      <Button variant="outline" size="sm" onClick={onTest} disabled={check.status === 'checking' || !canStart}>
        {check.status === 'checking' ? t('enroll.creds.testing') : t('enroll.creds.test')}
      </Button>
      {check.status === 'ok' && <span className="enroll-connection-result ok"><IconCheck size={13} /> {t('enroll.creds.connected')}</span>}
      {check.status === 'err' && (
        <span className="enroll-connection-result err">
          <IconAlert size={13} /> {check.failure ? failureInUserWords(check.failure, t, check.tried?.port) : t('enroll.creds.failed')}
        </span>
      )}
    </div>
  )
}

export function CredentialsForm({ printerId: _printerId, ip, adapterId, savedAccess, actionLabel, onStart, onCancel }: CredentialsFormProps) {
  const { t } = useI18n()
  const form = useLoginForm(adapterId, savedAccess)
  const [check, setCheck] = useState<CheckState>(NO_CHECK)
  // Only the newest check may answer, so an older one that ends late never replaces its result.
  const newestCheck = useRef(0)
  const login = loginOfFields(form.fields)
  const canStart = canStartWith(form.fields)

  function showCheck(checkNumber: number, outcome: CheckState) {
    if (checkNumber === newestCheck.current) setCheck(outcome)
  }
  function handleTestConnection() {
    var checkNumber = newestCheck.current + 1
    newestCheck.current = checkNumber
    setCheck({ status: 'checking', tried: login })
    window.b3d.printers.checkSsh(ip, login)
      .then((result) => showCheck(checkNumber, result.ok ? { status: 'ok', tried: login } : { status: 'err', failure: result.error, tried: login }))
      .catch((failure) => showCheck(checkNumber, { status: 'err', failure: mainProcessMessage(failure), tried: login }))
  }
  // A closed picker answers null, and the path the user already had stays.
  function fillKeyPath(pickedPath: string | null) {
    if (pickedPath !== null) form.edit.keyPath(pickedPath)
  }
  function browseForKeyFile() {
    window.b3d.printers.pickKeyFile().then(fillKeyPath).catch((failure) => console.error('[enroll] the key file picker failed', failure))
  }
  function handleStart() { onStart(login) }

  return (
    <>
      <div className="enroll-body">
        {form.explainEmptyLogin && <p className="u-hint-sm" role="status">{t('enroll.creds.no_defaults', { port: STANDARD_SSH_PORT })}</p>}
        <div className="enroll-fields">
          <LoginKindFields form={form} onBrowse={browseForKeyFile} />
          <UserAndPortFields form={form} />
          <EscalationFields form={form} />
          <ConnectionTest check={checkOfLogin(check, login)} canStart={canStart} onTest={handleTestConnection} />
        </div>
      </div>
      <div className="modal-foot">
        <Button variant="ghost" onClick={onCancel}>{t('btn.cancel')}</Button>
        <Button variant="primary" disabled={!canStart} onClick={handleStart}>{actionLabel ?? t('enroll.creds.start')}</Button>
      </div>
    </>
  )
}
