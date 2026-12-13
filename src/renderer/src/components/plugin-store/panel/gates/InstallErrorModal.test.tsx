// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { codedRefusal } from '@bespok3d/contract'
import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { setup } from '../../../../test/harness'
import { makeIndexEntry, makePlugin } from '../../../../test/fixtures'
import { InstallErrorModal } from './InstallErrorModal'
import { PACKAGE_REFUSED_PREFIX, PLACEMENT_REFUSED_PREFIX } from '../../../../../../main/store/package-refused'
import { malformedPackageMessage } from '../../../../../../main/store/malformed-package'
import { missingSettingMessage } from '../../../../../../main/store/missing-setting'
import { dependencyFailedMessage } from '../../../../../../main/store/dependency-failed'
import { makeT } from '../../../../i18n'
import { literalPatternSource } from '../../../../../../main/regexp-literal'

const en = makeT('en')

const plugin = makePlugin({ id: 'webcam-usb', name: 'webcam-usb', title: 'USB Camera' })

describe('InstallErrorModal', () => {
  it('names the plugin instead of leaving a literal {name} placeholder', () => {
    setup(<InstallErrorModal plugin={plugin} kind="install" errorMsg="boom" onRetry={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText('Could not install USB Camera')).toBeInTheDocument()
    expect(screen.queryByText(/\{name\}/)).toBeNull()
  })

  it('uses the remove verb when an uninstall fails, never "Could not install"', () => {
    setup(<InstallErrorModal plugin={plugin} kind="uninstall" errorMsg="boom" onRetry={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText('Could not remove USB Camera')).toBeInTheDocument()
    expect(screen.queryByText(/Could not install/)).toBeNull()
  })

  it('shows the generic failure with a Technical-details toggle', () => {
    setup(<InstallErrorModal plugin={plugin} kind="install" errorMsg="boom" onRetry={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText('Technical details')).toBeInTheDocument()
  })

  // main-index issue 13: a store uninstall whose call to the printer got no answer.
  it('tells a printer that never answered in user words, keeping the raw words behind the toggle', async () => {
    const errorMsg = "Error invoking remote method 'store:uninstall': Error: connect ETIMEDOUT 192.168.178.192:4269"
    const { user } = setup(<InstallErrorModal plugin={plugin} kind="uninstall" errorMsg={errorMsg} onRetry={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText(en('failure.printer_no_answer'))).toBeInTheDocument()
    expect(screen.queryByText(/ETIMEDOUT/)).toBeNull()
    await user.click(screen.getByText('Technical details'))
    expect(screen.getByText(/connect ETIMEDOUT 192\.168\.178\.192:4269/)).toBeInTheDocument()
  })

  it('renders a package refusal as tamper-specific copy with the reason as primary text and no toggle', () => {
    const errorMsg = `Error invoking remote method 'store:install': PackageRefusedError: ${PACKAGE_REFUSED_PREFIX}the signature on the package for "webcam-usb" does not check out against any key this app trusts, so it was not installed`
    setup(<InstallErrorModal plugin={plugin} kind="install" errorMsg={errorMsg} onRetry={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText('USB Camera was not installed')).toBeInTheDocument()
    expect(screen.getByText(en('refusal.app.untrusted_signature', { plugin: 'webcam-usb' }))).toBeInTheDocument()
    expect(screen.queryByText('Technical details')).toBeNull()
  })

  it('shows a placement refusal in the printer\'s own words, never as a failed security check, and offers no Retry', () => {
    const sentence = 'USB Camera needs to run a service as the klipper user, which this printer does not offer.'
    const errorMsg = `Error invoking remote method 'store:install': Error: ${PLACEMENT_REFUSED_PREFIX}${sentence}`
    setup(<InstallErrorModal plugin={plugin} kind="install" errorMsg={errorMsg} onRetry={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText('USB Camera was not installed')).toBeInTheDocument()
    expect(screen.getByText(sentence)).toBeInTheDocument()
    expect(screen.queryByText(/security check/)).toBeNull()
    expect(screen.queryByText('Retry')).toBeNull()
  })

  it('renders a malformed package as a packaging defect, lists the offending files behind the toggle, and offers no Retry', async () => {
    const offending = 'files/site-packages/foo/__pycache__/bar.cpython-311.pyc'
    const errorMsg = `Error invoking remote method 'store:install': Error: ${malformedPackageMessage('undeclared_member', [offending])}`
    const { user } = setup(<InstallErrorModal plugin={plugin} kind="install" errorMsg={errorMsg} onRetry={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText('USB Camera is packaged incorrectly')).toBeInTheDocument()
    expect(screen.queryByText('Retry')).toBeNull()
    await user.click(screen.getByText('Technical details'))
    expect(screen.getByText(new RegExp(literalPatternSource(offending)))).toBeInTheDocument()
  })

  // Bespok3d-desktop#77: a setting with no value read as "a problem with the plugin itself".
  it('names the missing setting by its form label, says nothing was installed, and offers no Retry', () => {
    const needsHost = makePlugin({ id: 'panda-breath', title: 'Panda Breath', config: [{ key: 'PANDA_HOST', label: 'Panda Breath address', type: 'text', scope: 'printer' }] })
    const errorMsg = `Error invoking remote method 'store:install': Error: ${missingSettingMessage(['PANDA_HOST', 'API_KEY'])}`
    setup(<InstallErrorModal plugin={needsHost} kind="install" errorMsg={errorMsg} onRetry={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText('Panda Breath needs a setting first')).toBeInTheDocument()
    expect(screen.getByText(/needs a value for: Panda Breath address, API_KEY\./)).toBeInTheDocument()
    expect(screen.queryByText(/problem with the plugin itself/)).toBeNull()
    expect(screen.queryByText('Retry')).toBeNull()
  })

  it('blames the dependency that did not install, and names its settings by its own labels', async () => {
    const dependency = makeIndexEntry({ name: 'panda-breath', title: 'Panda Breath', config: [{ key: 'PANDA_HOST', label: 'Panda Breath address', type: 'text' }] })
    const errorMsg = `Error invoking remote method 'store:install': Error: ${dependencyFailedMessage('panda-breath', missingSettingMessage(['PANDA_HOST']))}`
    setup(<InstallErrorModal plugin={plugin} kind="install" errorMsg={errorMsg} onRetry={vi.fn()} onClose={vi.fn()} />, { withCatalog: true, catalog: [dependency] })
    expect(await screen.findByText('Panda Breath needs a setting first')).toBeInTheDocument()
    expect(screen.getByText(/needs a value for: Panda Breath address\./)).toBeInTheDocument()
    expect(screen.queryByText(/USB Camera/)).toBeNull()
  })

  it('names a refused dependency the catalog does not list, never the plugin that waited on it', () => {
    const sentence = 'ghost-dep needs a printer path this printer does not have.'
    const errorMsg = `Error invoking remote method 'store:install': Error: ${dependencyFailedMessage('ghost-dep', `${PLACEMENT_REFUSED_PREFIX}${sentence}`)}`
    setup(<InstallErrorModal plugin={plugin} kind="install" errorMsg={errorMsg} onRetry={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText('ghost-dep was not installed')).toBeInTheDocument()
    expect(screen.getByText(sentence)).toBeInTheDocument()
    expect(screen.queryByText(/USB Camera/)).toBeNull()
  })

  it('keeps the dependency marker out of the technical details of a dependency that failed for a plain reason', async () => {
    const errorMsg = `Error invoking remote method 'store:install': Error: ${dependencyFailedMessage('ghost-dep', 'disk full on the printer')}`
    const { user } = setup(<InstallErrorModal plugin={plugin} kind="install" errorMsg={errorMsg} onRetry={vi.fn()} onClose={vi.fn()} />)
    await user.click(screen.getByText('Technical details'))
    expect(screen.getByText(/disk full on the printer/)).toBeInTheDocument()
    expect(screen.queryByText(/DEPENDENCY_FAILED/)).toBeNull()
  })
})

describe('InstallErrorModal for a coded printer refusal', () => {
  it('writes a coded placement refusal in the user language', () => {
    const refusal = codedRefusal('runas_unmapped', { plugin: 'webcam-usb', users: ['klipper'] }, 'webcam-usb needs to run a service as the "klipper" user.')
    const errorMsg = `Error invoking remote method 'store:install': Error: ${PLACEMENT_REFUSED_PREFIX}${refusal}`
    setup(<InstallErrorModal plugin={plugin} kind="install" errorMsg={errorMsg} onRetry={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText(en('refusal.runas_unmapped', { plugin: 'webcam-usb', users: '"klipper"' }))).toBeInTheDocument()
    expect(screen.queryByText(/refusal: /)).toBeNull()
  })

  it('writes a coded refusal of a plain failure in the user language', () => {
    const refusal = codedRefusal('blocked', { actions: ['restart-klipper'] }, 'The printer is busy.')
    const errorMsg = `Error invoking remote method 'store:install': Error: ${refusal}`
    setup(<InstallErrorModal plugin={plugin} kind="install" errorMsg={errorMsg} onRetry={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText(en('refusal.blocked', { actions: 'Klipper' }))).toBeInTheDocument()
  })

  it('keeps the printer sentence, never its code, in the technical details and the report', async () => {
    const sourcelessPlugin = makePlugin({ id: 'webcam-usb', name: 'webcam-usb', title: 'USB Camera', sources: [] })
    const refusal = codedRefusal('blocked', { actions: ['restart-klipper'] }, 'The printer is busy printing.')
    const errorMsg = `Error invoking remote method 'store:install': Error: ${refusal}`
    const { user } = setup(<InstallErrorModal plugin={sourcelessPlugin} kind="install" errorMsg={errorMsg} onRetry={vi.fn()} onClose={vi.fn()} />)
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })

    await user.click(screen.getByText('Technical details'))
    await user.click(screen.getByText(en('install_error.copy')))

    expect(screen.getByText('The printer is busy printing.')).toBeInTheDocument()
    expect(screen.queryByText(/refusal: /)).toBeNull()
    expect(writeText.mock.calls[0][0]).toContain('The printer is busy printing.')
    expect(writeText.mock.calls[0][0]).not.toContain('refusal: ')
  })

  describe('the five kinds', () => {
    function wrap(message: string): string {
      return `Error invoking remote method 'store:install': Error: ${message}`
    }
    const refusedSentence = `${PACKAGE_REFUSED_PREFIX}the signature on the package for "webcam-usb" does not check out against any key this app trusts, so it was not installed`
    const kinds = [
      { kind: 'generic', errorMsg: 'boom', retry: true },
      { kind: 'refused', errorMsg: wrap(`PackageRefusedError: ${refusedSentence}`), retry: true },
      { kind: 'malformed', errorMsg: wrap(malformedPackageMessage('undeclared_member', ['files/a.pyc'])), retry: false },
      { kind: 'missing_setting', errorMsg: wrap(missingSettingMessage(['API_KEY'])), retry: false },
      { kind: 'placement', errorMsg: wrap(`${PLACEMENT_REFUSED_PREFIX}The printer does not offer that.`), retry: false },
    ]

    it.each(kinds)('renders the $kind kind with its own head and the Retry only when it can help', ({ kind, errorMsg, retry }) => {
      const { container } = setup(<InstallErrorModal plugin={plugin} kind="install" errorMsg={errorMsg} onRetry={vi.fn()} onClose={vi.fn()} />)
      expect(container.ownerDocument.querySelector(`.modal-head[data-kind="${kind}"]`)).not.toBeNull()
      expect(screen.queryByRole('button', { name: en('btn.retry') }) !== null).toBe(retry)
      expect(screen.getByRole('button', { name: en('btn.close') })).toBeInTheDocument()
    })

    it('gives the five kinds five different headlines or guidance', () => {
      const heads = kinds.map(({ errorMsg }) => {
        const view = setup(<InstallErrorModal plugin={plugin} kind="install" errorMsg={errorMsg} onRetry={vi.fn()} onClose={vi.fn()} />)
        const text = view.container.ownerDocument.querySelector('.modal-scroll')?.textContent ?? ''
        view.unmount()

        return text
      })
      expect(new Set(heads).size).toBe(kinds.length)
    })
  })
})
