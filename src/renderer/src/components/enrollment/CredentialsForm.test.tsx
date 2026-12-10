// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { act, screen } from '@testing-library/react'
import { setup } from '../../test/harness'
import { makeAdapterInfo } from '../../test/fixtures'
import type { PrinterAccess } from '../../../../main/printers/ssh-login'
import { CredentialsForm } from './CredentialsForm'

function formFor(adapterId: string) {
  return <CredentialsForm printerId="printer-1" ip="192.0.2.23" adapterId={adapterId} onStart={vi.fn()} onCancel={vi.fn()} />
}

function renderForm(printers = {}) {
  return setup(formFor('snapmaker-u1'), { b3d: { printers } })
}

function renderAccessForm(printers = {}, savedAccess?: PrinterAccess) {
  var onStart = vi.fn()
  var form = <CredentialsForm printerId="printer-1" ip="192.0.2.23" adapterId="snapmaker-u1" savedAccess={savedAccess} onStart={onStart} onCancel={vi.fn()} />

  return { ...setup(form, { b3d: { printers } }), onStart }
}

function adapterDefaultsArriveLater() {
  var arrive = { now: () => {} }
  var adapterGet = vi.fn(() => new Promise((resolve) => {
    arrive.now = () => resolve(makeAdapterInfo({ defaults: { sshUser: 'root', sshPort: 2200, sshPasswordHint: '', runtimeUser: 'lava' } }))
  }))

  return { adapterGet, arrive }
}

describe('CredentialsForm', () => {
  it('ties each label to its field', async () => {
    renderForm()
    expect(screen.getByLabelText('SSH password')).toHaveAttribute('type', 'password')
    expect(await screen.findByDisplayValue('root')).toBe(screen.getByLabelText('SSH user'))
    expect(screen.getByLabelText('Port')).toHaveValue(22)
  })

  it('says why the login fields start empty when the adapter cannot be read, while the fields still match it', async () => {
    var { user } = renderForm({ adapterGet: vi.fn().mockRejectedValue(new Error('fixture adapter unreadable')) })
    expect(await screen.findByText(/could not read this printer's adapter/)).toBeInTheDocument()
    expect(screen.getByLabelText('SSH user')).toHaveValue('')
    expect(screen.getByLabelText('Port')).toHaveValue(22)

    await user.type(screen.getByLabelText('SSH user'), 'owner')
    expect(screen.queryByText(/could not read this printer's adapter/)).not.toBeInTheDocument()
    await user.clear(screen.getByLabelText('SSH user'))
    expect(screen.getByText(/could not read this printer's adapter/)).toBeInTheDocument()
  })

  it('drops the last adapter defaults when the next adapter cannot be read', async () => {
    var adapterGet = vi.fn()
      .mockResolvedValueOnce(makeAdapterInfo({ defaults: { sshUser: 'fixture-factory-user', sshPort: 2200, sshPasswordHint: '', runtimeUser: 'lava' } }))
      .mockRejectedValue(new Error('fixture adapter unreadable'))
    var { rerender } = renderForm({ adapterGet })
    expect(await screen.findByDisplayValue('fixture-factory-user')).toBeInTheDocument()

    rerender(formFor('fixture-other-adapter'))
    expect(await screen.findByText(/could not read this printer's adapter/)).toBeInTheDocument()
    expect(screen.getByLabelText('SSH user')).toHaveValue('')
    expect(screen.getByLabelText('Port')).toHaveValue(22)
  })

  it('never starts with a port no printer can listen on', async () => {
    var { user } = renderForm()
    await user.type(screen.getByLabelText('SSH password'), 'their-secret')
    await user.clear(screen.getByLabelText('Port'))
    await user.type(screen.getByLabelText('Port'), '70000')
    expect(screen.getByRole('button', { name: 'Test connection' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Start enrollment' })).toBeDisabled()
  })

  it('leaves a cleared port empty and never starts with it', async () => {
    var { user } = renderForm()
    await user.type(screen.getByLabelText('SSH password'), 'their-secret')
    await user.clear(screen.getByLabelText('Port'))
    expect(screen.getByLabelText('Port')).toHaveValue(null)
    expect(screen.getByRole('button', { name: 'Start enrollment' })).toBeDisabled()
  })

  it('never lets late adapter defaults overwrite the user and port the user typed', async () => {
    var lateDefaults = adapterDefaultsArriveLater()
    var { user } = renderForm({ adapterGet: lateDefaults.adapterGet })
    await user.type(screen.getByLabelText('SSH user'), 'owner')
    await user.clear(screen.getByLabelText('Port'))
    await user.type(screen.getByLabelText('Port'), '2222')

    await act(async () => lateDefaults.arrive.now())
    expect(screen.getByLabelText('SSH user')).toHaveValue('owner')
    expect(screen.getByLabelText('Port')).toHaveValue(2222)
  })
})

describe('CredentialsForm test connection', () => {
  it('tells a failed test connection in user words, for the port it tried', async () => {
    var { user } = renderForm({ checkSsh: vi.fn().mockResolvedValue({ ok: false, error: 'connect ECONNREFUSED 192.0.2.23:2222' }) })
    await user.type(screen.getByLabelText('SSH password'), 'their-secret')
    await user.clear(screen.getByLabelText('Port'))
    await user.type(screen.getByLabelText('Port'), '2222')
    await user.click(screen.getByRole('button', { name: 'Test connection' }))
    expect(await screen.findByText(/^The printer refused the SSH connection/)).toBeInTheDocument()
  })

  it('tells a test connection the app could not run, instead of testing forever', async () => {
    var { user } = renderForm({ checkSsh: vi.fn().mockRejectedValue(new Error('Timed out while waiting for handshake')) })
    await user.type(screen.getByLabelText('SSH password'), 'their-secret')
    await user.click(screen.getByRole('button', { name: 'Test connection' }))
    expect(await screen.findByText(/^The printer did not finish the SSH login in time/)).toBeInTheDocument()
  })

  it('drops a test connection result once the user edits what it tested', async () => {
    var { user } = renderForm({ checkSsh: vi.fn().mockResolvedValue({ ok: true }) })
    await user.type(screen.getByLabelText('SSH password'), 'their-secret')
    await user.click(screen.getByRole('button', { name: 'Test connection' }))
    expect(await screen.findByText('Connected')).toBeInTheDocument()

    await user.type(screen.getByLabelText('SSH password'), '-changed')
    expect(screen.queryByText('Connected')).not.toBeInTheDocument()
  })

  it('never shows a late test connection answer for values the user changed meanwhile', async () => {
    var answer = { give: (_outcome: { ok: boolean }) => {} }
    var checkSsh = vi.fn(() => new Promise((resolve) => { answer.give = resolve }))
    var { user } = renderForm({ checkSsh })
    await user.type(screen.getByLabelText('SSH password'), 'their-secret')
    await user.click(screen.getByRole('button', { name: 'Test connection' }))
    await user.type(screen.getByLabelText('SSH password'), '-changed')

    await act(async () => answer.give({ ok: true }))
    expect(screen.queryByText('Connected')).not.toBeInTheDocument()
  })

  it("waits for the adapter's own port before it tests or starts", async () => {
    var lateDefaults = adapterDefaultsArriveLater()
    var { user } = renderForm({ adapterGet: lateDefaults.adapterGet })
    await user.type(screen.getByLabelText('SSH user'), 'owner')
    await user.type(screen.getByLabelText('SSH password'), 'their-secret')
    expect(screen.getByLabelText('Port')).toHaveValue(null)
    expect(screen.getByRole('button', { name: 'Test connection' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Start enrollment' })).toBeDisabled()

    await act(async () => lateDefaults.arrive.now())
    expect(screen.getByLabelText('Port')).toHaveValue(2200)
    expect(screen.getByRole('button', { name: 'Test connection' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Start enrollment' })).toBeEnabled()
  })

  it('never lets an older test connection that ends late replace the newer result', async () => {
    var answers: Array<(outcome: { ok: boolean }) => void> = []
    var checkSsh = vi.fn(() => new Promise((resolve) => { answers.push(resolve) }))
    var { user } = renderForm({ checkSsh })
    await user.type(screen.getByLabelText('SSH password'), 'their-secret')
    await user.click(screen.getByRole('button', { name: 'Test connection' }))
    await user.clear(screen.getByLabelText('Port'))
    await user.type(screen.getByLabelText('Port'), '2222')
    await user.click(screen.getByRole('button', { name: 'Test connection' }))

    await act(async () => answers[1]({ ok: true }))
    await act(async () => answers[0]({ ok: false }))
    expect(screen.getByText('Connected')).toBeInTheDocument()
  })
})

describe('CredentialsForm login kind and root method', () => {
  it('shows the password field only for a password login, and the key file fields only for a key login', async () => {
    var { user } = renderAccessForm()
    expect(screen.getByLabelText('SSH password')).toBeInTheDocument()
    expect(screen.queryByLabelText('Private key file')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Key file' }))
    expect(screen.queryByLabelText('SSH password')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Private key file')).toBeInTheDocument()
    expect(screen.getByLabelText('Key passphrase (if it has one)')).toHaveAttribute('type', 'password')
  })

  it('asks for the sudo password only on a key login, and for the root password only with su -', async () => {
    var { user } = renderAccessForm()
    await user.click(screen.getByRole('button', { name: 'sudo' }))
    expect(screen.queryByLabelText('Password for sudo (if it asks)')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Already root' }))
    await user.click(screen.getByRole('button', { name: 'Key file' }))
    expect(screen.queryByLabelText('Password for sudo (if it asks)')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'sudo' }))
    expect(screen.getByLabelText('Password for sudo (if it asks)')).toBeInTheDocument()
    expect(screen.queryByLabelText('Root password')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'su -' }))
    expect(screen.queryByLabelText('Password for sudo (if it asks)')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Root password')).toHaveAttribute('type', 'password')
  })

  it('starts a key login without a password, and su - only once the root password is there', async () => {
    var { user } = renderAccessForm()
    expect(await screen.findByDisplayValue('root')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Key file' }))
    expect(screen.getByRole('button', { name: 'Start enrollment' })).toBeDisabled()

    await user.type(screen.getByLabelText('Private key file'), '/keys/printer')
    expect(screen.getByRole('button', { name: 'Start enrollment' })).toBeEnabled()

    await user.click(screen.getByRole('button', { name: 'su -' }))
    expect(screen.getByRole('button', { name: 'Start enrollment' })).toBeDisabled()
    await user.type(screen.getByLabelText('Root password'), 'root-secret')
    expect(screen.getByRole('button', { name: 'Start enrollment' })).toBeEnabled()
  })

  it('prefills the login kind, key file and root method saved for this printer, never a secret', () => {
    renderAccessForm({}, { loginKind: 'key', keyPath: '/keys/saved', escalation: 'su' })
    expect(screen.getByRole('button', { name: 'Key file' })).toHaveClass('active')
    expect(screen.getByRole('button', { name: 'su -' })).toHaveClass('active')
    expect(screen.getByLabelText('Private key file')).toHaveValue('/keys/saved')
    expect(screen.getByLabelText('Key passphrase (if it has one)')).toHaveValue('')
    expect(screen.getByLabelText('Root password')).toHaveValue('')
  })

  it('fills the key file the user picked, and keeps it when the picker is closed', async () => {
    var picker = { answer: (_pickedPath: string | null) => {} }
    var pickKeyFile = vi.fn(() => new Promise((resolve) => { picker.answer = resolve }))
    var { user } = renderAccessForm({ pickKeyFile })
    await user.click(screen.getByRole('button', { name: 'Key file' }))

    await user.click(screen.getByRole('button', { name: 'Browse…' }))
    await act(async () => picker.answer('/keys/picked'))
    expect(screen.getByLabelText('Private key file')).toHaveValue('/keys/picked')

    await user.click(screen.getByRole('button', { name: 'Browse…' }))
    await act(async () => picker.answer(null))
    expect(screen.getByLabelText('Private key file')).toHaveValue('/keys/picked')
  })
})

describe('CredentialsForm login sent to the printer', () => {
  it('tests a key login with its access and its secrets', async () => {
    var checkSsh = vi.fn().mockResolvedValue({ ok: true })
    var { user } = renderAccessForm({ checkSsh })
    expect(await screen.findByDisplayValue('root')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Key file' }))
    await user.type(screen.getByLabelText('Private key file'), '/keys/printer')
    await user.type(screen.getByLabelText('Key passphrase (if it has one)'), 'key-secret')
    await user.click(screen.getByRole('button', { name: 'sudo' }))
    await user.type(screen.getByLabelText('Password for sudo (if it asks)'), 'sudo-secret')
    await user.click(screen.getByRole('button', { name: 'Test connection' }))

    expect(checkSsh).toHaveBeenCalledWith('192.0.2.23', {
      user: 'root', password: 'sudo-secret', port: 22, keyPassphrase: 'key-secret',
      access: { loginKind: 'key', keyPath: '/keys/printer', escalation: 'sudo' },
    })
  })

  it('starts a password login with su - carrying its access and the root password', async () => {
    var { user, onStart } = renderAccessForm()
    expect(await screen.findByDisplayValue('root')).toBeInTheDocument()
    await user.type(screen.getByLabelText('SSH password'), 'login-secret')
    await user.click(screen.getByRole('button', { name: 'su -' }))
    await user.type(screen.getByLabelText('Root password'), 'root-secret')
    await user.click(screen.getByRole('button', { name: 'Start enrollment' }))

    expect(onStart).toHaveBeenCalledWith({
      user: 'root', password: 'login-secret', port: 22, rootPassword: 'root-secret',
      access: { loginKind: 'password', escalation: 'su' },
    })
  })
})
