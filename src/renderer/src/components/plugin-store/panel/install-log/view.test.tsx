// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { codedRefusal } from '@bespok3d/contract'
import { describe, it, expect } from 'vitest'
import { screen } from '@testing-library/react'
import { setup } from '../../../../test/harness'
import { InstallLogView } from './view'
import { makeT } from '../../../../i18n'

// The app writes a 'verify' phase for a package it refused before anything reached the printer.
const REFUSED_BEFORE_UPLOAD: InstallLog = {
  pluginId: 'webcam-usb',
  timestamp: 0,
  ok: false,
  phases: [{ id: 'verify', label: 'Package check', ok: false, items: [{ label: 'Refused', ok: false, output: 'not signed' }] }],
}

const UNTRUSTED_REFUSAL = 'the signature on the package for "webcam-usb" does not check out against any key this app trusts, so it was not installed'

const DEPENDENCY_REFUSAL = codedRefusal('dependency_not_installed', { plugin: 'spoolman' }, 'not installed because "spoolman", which it needs, was not installed either')

function refusedWith(output: string): InstallLog {
  return { ...REFUSED_BEFORE_UPLOAD, phases: [{ ...REFUSED_BEFORE_UPLOAD.phases[0], items: [{ label: 'Refused', ok: false, output }] }] }
}

describe('InstallLogView', () => {
  it('names the package check in words, not by its phase id', () => {
    setup(<InstallLogView log={REFUSED_BEFORE_UPLOAD} />)
    expect(screen.getByText('Package check')).toBeInTheDocument()
    expect(screen.queryByText('verify')).toBeNull()
  })

  it('tells a refusal the app wrote in the user language', async () => {
    const { user } = setup(<InstallLogView log={refusedWith(UNTRUSTED_REFUSAL)} />)
    await user.click(screen.getByText('Package check'))
    await user.click(screen.getByText('Refused'))
    expect(screen.getByText(makeT('en')('refusal.app.untrusted_signature', { plugin: 'webcam-usb' }))).toBeInTheDocument()
    expect(screen.queryByText(UNTRUSTED_REFUSAL)).toBeNull()
  })

  // The log is where the printer's own words are read: a line among them is never swapped for a summary.
  it('keeps what the printer wrote word for word, even a line it refused a setting with', async () => {
    const printerOutput = "placing files\nVariable 'HOST' allows only letters, numbers, spaces, and . , - : / _ @. Got: 'a;b'"
    const { user } = setup(<InstallLogView log={refusedWith(printerOutput)} />)
    await user.click(screen.getByText('Package check'))
    await user.click(screen.getByText('Refused'))
    expect(screen.getByText(/placing files/)).toHaveTextContent(printerOutput.replace('\n', ' '))
  })
  it('writes a printer refusal in the log in the user language', async () => {
    const { user } = setup(<InstallLogView log={refusedWith(DEPENDENCY_REFUSAL)} />)
    await user.click(screen.getByText('Package check'))
    await user.click(screen.getByText('Refused'))
    expect(screen.getByText(makeT('en')('refusal.dependency_not_installed', { plugin: 'spoolman' }))).toBeInTheDocument()
    expect(screen.queryByText(/refusal: /)).toBeNull()
  })

  it('names a step the printer refused in the user language', async () => {
    const refusedStep: InstallLog = { ...REFUSED_BEFORE_UPLOAD, phases: [{ ...REFUSED_BEFORE_UPLOAD.phases[0], items: [{ label: DEPENDENCY_REFUSAL, ok: false, output: '' }] }] }
    const { user } = setup(<InstallLogView log={refusedStep} />)
    await user.click(screen.getByText('Package check'))
    expect(screen.getByText(makeT('en')('refusal.dependency_not_installed', { plugin: 'spoolman' }))).toBeInTheDocument()
    expect(screen.queryByText(/refusal: /)).toBeNull()
  })

  it('keeps every line of a printer log that quotes a refusal', async () => {
    const { user } = setup(<InstallLogView log={refusedWith(`unpacked 3 files\n${DEPENDENCY_REFUSAL}`)} />)
    await user.click(screen.getByText('Package check'))
    await user.click(screen.getByText('Refused'))
    expect(screen.getByText(/unpacked 3 files/)).toBeInTheDocument()
  })
})
