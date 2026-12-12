// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { screen } from '@testing-library/react'
import { setup } from '../../../../test/harness'
import { makeT } from '../../../../i18n'
import { GitHostPane } from './index'

const en = makeT('en')

function renderPane(gitHost: Partial<Window['b3d']['gitHost']> = {}) {
  return setup(<GitHostPane onSettingsUpdated={vi.fn()} />, { b3d: { gitHost } })
}

function storageToggle() {
  return screen.findByRole('switch', { name: en('githost.storage.shared_file') })
}

afterEach(() => vi.restoreAllMocks())

describe('sharing the sign-in between Bespok3d versions', () => {
  it('is off while the sign-in is in the system keychain', async () => {
    renderPane()

    expect(await storageToggle()).toHaveAttribute('aria-checked', 'false')
  })

  it('moves the sign-in to the shared file and reads the account from there', async () => {
    const getAccount = vi.fn().mockResolvedValueOnce(null).mockResolvedValue({ login: 'tester', name: 'Tester' })
    const secretStorage = vi.fn().mockResolvedValueOnce('keychain').mockResolvedValue('shared-file')
    const { user, b3d } = renderPane({ getAccount, secretStorage, listRepos: vi.fn().mockResolvedValue([]) })

    await user.click(await storageToggle())

    expect(b3d.gitHost.setSecretStorage).toHaveBeenCalledWith('shared-file')
    expect(await screen.findByText('@tester')).toBeInTheDocument()
    expect(await storageToggle()).toHaveAttribute('aria-checked', 'true')
  })

  it('says so when the sign-in could not be moved', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { user } = renderPane({ setSecretStorage: vi.fn().mockRejectedValue(new Error('no machine id')) })

    await user.click(await storageToggle())

    expect(await screen.findByText(en('githost.storage.switch_failed'))).toBeInTheDocument()
    expect(await storageToggle()).toHaveAttribute('aria-checked', 'false')
  })

  it('shows the way to connect again when the new place holds no sign-in', async () => {
    const getAccount = vi.fn().mockResolvedValueOnce({ login: 'tester', name: 'Tester' }).mockResolvedValue(null)
    const { user } = renderPane({ getAccount, listRepos: vi.fn().mockResolvedValue([]) })
    await screen.findByText('@tester')

    await user.click(await storageToggle())

    expect(await screen.findByRole('button', { name: en('githost.connect.github') })).toBeInTheDocument()
    expect(screen.queryByText('@tester')).not.toBeInTheDocument()
  })

  it('moves the sign-in only once when the switch is pressed twice', async () => {
    const neverSettles = new Promise<never>(function hold() {})
    const setSecretStorage = vi.fn(() => neverSettles)
    const { user } = renderPane({ setSecretStorage })
    const toggle = await storageToggle()

    await user.click(toggle)
    await user.click(toggle)

    expect(setSecretStorage).toHaveBeenCalledTimes(1)
    expect(toggle).toBeDisabled()
  })
})
