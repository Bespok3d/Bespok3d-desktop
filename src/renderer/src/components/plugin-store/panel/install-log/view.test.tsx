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

  it('tells a refusal the app wrote in the user language', () => {
    setup(<InstallLogView log={refusedWith(UNTRUSTED_REFUSAL)} />)
    expect(screen.getByText(makeT('en')('refusal.app.untrusted_signature', { plugin: 'webcam-usb' }))).toBeInTheDocument()
    expect(screen.queryByText(UNTRUSTED_REFUSAL)).toBeNull()
  })

  // The log is where the printer's own words are read: a line among them is never swapped for a summary.
  it('keeps what the printer wrote word for word, even a line it refused a setting with', async () => {
    const printerOutput = "placing files\nVariable 'HOST' allows only letters, numbers, spaces, and . , - : / _ @. Got: 'a;b'"
    setup(<InstallLogView log={refusedWith(printerOutput)} />)
    expect(screen.getByText(/placing files/)).toHaveTextContent(printerOutput.replace('\n', ' '))
  })
  it('writes a printer refusal in the log in the user language', () => {
    setup(<InstallLogView log={refusedWith(DEPENDENCY_REFUSAL)} />)
    expect(screen.getByText(makeT('en')('refusal.dependency_not_installed', { plugin: 'spoolman' }))).toBeInTheDocument()
    expect(screen.queryByText(/refusal: /)).toBeNull()
  })

  it('names a step the printer refused in the user language', () => {
    const refusedStep: InstallLog = { ...REFUSED_BEFORE_UPLOAD, phases: [{ ...REFUSED_BEFORE_UPLOAD.phases[0], items: [{ label: DEPENDENCY_REFUSAL, ok: false, output: '' }] }] }
    setup(<InstallLogView log={refusedStep} />)
    expect(screen.getByText(makeT('en')('refusal.dependency_not_installed', { plugin: 'spoolman' }))).toBeInTheDocument()
    expect(screen.queryByText(/refusal: /)).toBeNull()
  })

  it('keeps every line of a printer log that quotes a refusal', () => {
    setup(<InstallLogView log={refusedWith(`unpacked 3 files\n${DEPENDENCY_REFUSAL}`)} />)
    expect(screen.getByText(/unpacked 3 files/)).toBeInTheDocument()
  })

  it('opens a failed step and closes a passed one, under a header that says how the run ended', () => {
    const mixed: InstallLog = {
      pluginId: 'webcam-usb', timestamp: 0, ok: false,
      phases: [
        { id: 'upload', label: 'Upload', ok: true, items: [{ label: 'Copied', ok: true, output: 'ok' }] },
        { id: 'apply', label: 'Apply', ok: false, items: [{ label: 'Restarted', ok: false, output: 'boom' }] },
      ],
    }
    setup(<InstallLogView log={mixed} />)
    const when = new Date(0).toLocaleString()
    expect(screen.getByText(makeT('en')('panel.log.failed', { when }))).toHaveClass('ink-3')
    expect(document.querySelector('.log-phase[data-ok="true"]')).toHaveTextContent('Upload')
    expect(document.querySelector('.log-phase[data-ok="false"]')).toHaveTextContent('Apply')
    expect(screen.getByText('Copied').closest('details')).not.toHaveAttribute('open')
    expect(screen.getByText('Restarted').closest('details')).toHaveAttribute('open')
    expect(document.querySelector('.log-output.mono')).toHaveTextContent('ok')
  })

  it('says the run finished when every phase passed', () => {
    const finished: InstallLog = { ...REFUSED_BEFORE_UPLOAD, ok: true, phases: [{ id: 'upload', label: 'Upload', ok: true, items: [{ label: 'Copied', ok: true, output: '' }] }] }
    setup(<InstallLogView log={finished} />)
    expect(screen.getByText(makeT('en')('panel.log.ok', { when: new Date(0).toLocaleString() }))).toBeInTheDocument()
    expect(document.querySelector('.log-output')).toBeNull()
  })
})
