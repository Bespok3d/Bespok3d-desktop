// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { setup } from '../../../../test/harness'
import { makeT } from '../../../../i18n'
import { UninstallConfirm } from './UninstallConfirm'

const en = makeT('en')

interface RenderOptions {
  dependents?: string[]
  onBackupData?: () => Promise<boolean>
}

function renderConfirm(options: RenderOptions = {}) {
  var onUninstall = vi.fn<(eraseData: boolean) => void>()
  var onCancel = vi.fn()
  var harness = setup(
    <UninstallConfirm
      pluginTitle="RFID NTAG" dependents={options.dependents ?? []} onBackupData={options.onBackupData}
      onUninstall={onUninstall} onCancel={onCancel}
    />,
  )

  return { ...harness, onUninstall, onCancel }
}

function eraseBox() {
  return screen.getByRole('checkbox', { name: en('store.uninstall.erase') })
}

function backupBox() {
  return screen.queryByRole('checkbox', { name: en('store.uninstall.backup') })
}

function uninstallButton() {
  return screen.getByRole('button', { name: en('btn.uninstall') })
}

// A backup that is still saving until the test calls finishBackup.
function backupStillSaving() {
  var finishBackup = vi.fn()
  var onBackupData = vi.fn(function startBackup() {
    return new Promise<boolean>(function holdUntilFinished(resolve) {
      finishBackup.mockImplementation(() => resolve(true))
    })
  })

  return { finishBackup, onBackupData }
}

describe('UninstallConfirm, keeping or erasing the data', () => {
  it('keeps the data unless the user ticks the box', async () => {
    var { user, onUninstall } = renderConfirm()
    expect(eraseBox()).not.toBeChecked()
    expect(screen.getByText(en('store.uninstall.keep_line'))).toBeInTheDocument()

    await user.click(uninstallButton())
    expect(onUninstall).toHaveBeenCalledWith(false)
  })

  it('says what erasing removes and passes the choice on', async () => {
    var { user, onUninstall } = renderConfirm()
    await user.click(eraseBox())
    expect(screen.getByText(en('store.uninstall.erase_line'))).toBeInTheDocument()
    expect(screen.queryByText(en('store.uninstall.keep_line'))).not.toBeInTheDocument()

    await user.click(uninstallButton())
    expect(onUninstall).toHaveBeenCalledWith(true)
  })

  it('offers a backup only when erasing and a backup is possible', async () => {
    var { user, unmount } = renderConfirm({ onBackupData: vi.fn().mockResolvedValue(true) })
    var withoutBackup: ReturnType<typeof renderConfirm>
    expect(backupBox()).not.toBeInTheDocument()
    await user.click(eraseBox())
    expect(backupBox()).not.toBeChecked()
    unmount()

    withoutBackup = renderConfirm()
    await withoutBackup.user.click(eraseBox())
    expect(backupBox()).not.toBeInTheDocument()
  })


  it('names what else goes when other plugins depend on it', async () => {
    var { user, onUninstall } = renderConfirm({ dependents: ['spoolman'] })
    expect(screen.getByText(en('store.cascade.title'))).toBeInTheDocument()
    expect(screen.getByText(en('store.cascade.summary', { plugin: 'RFID NTAG', deps: 'spoolman' }))).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: en('store.cascade.confirm') }))
    expect(onUninstall).toHaveBeenCalledWith(false)
  })
})

describe('UninstallConfirm, backing the data up first', () => {
  it('backs the data up first, then uninstalls with the data erased', async () => {
    var onBackupData = vi.fn().mockResolvedValue(true)
    var { user, onUninstall } = renderConfirm({ onBackupData })
    await user.click(eraseBox())
    await user.click(backupBox() as HTMLElement)

    await user.click(uninstallButton())
    expect(onBackupData).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(onUninstall).toHaveBeenCalledWith(true))
  })

  it('removes nothing and says why when the backup fails', async () => {
    var consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    var onBackupData = vi.fn().mockRejectedValue(new Error('The printer did not answer.'))
    var { user, onUninstall } = renderConfirm({ onBackupData })
    var failureLine: HTMLElement
    await user.click(eraseBox())
    await user.click(backupBox() as HTMLElement)

    await user.click(uninstallButton())
    failureLine = await screen.findByRole('alert')
    expect(failureLine).toHaveTextContent(en('store.uninstall.backup_failed'))
    expect(failureLine).toHaveTextContent('The printer did not answer.')
    expect(onUninstall).not.toHaveBeenCalled()
    consoleError.mockRestore()
  })

  it('stays open with no error when the user closes the save dialog', async () => {
    var onBackupData = vi.fn().mockResolvedValue(false)
    var { user, onUninstall } = renderConfirm({ onBackupData })
    await user.click(eraseBox())
    await user.click(backupBox() as HTMLElement)

    await user.click(uninstallButton())
    await vi.waitFor(() => expect(uninstallButton()).toBeEnabled())
    expect(onUninstall).not.toHaveBeenCalled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('locks the choices and the button while the backup is saving, so one backup runs', async () => {
    var onBackupData = vi.fn<() => Promise<boolean>>().mockReturnValue(new Promise(() => undefined))
    var { user } = renderConfirm({ onBackupData })
    await user.click(eraseBox())
    await user.click(backupBox() as HTMLElement)

    await user.click(uninstallButton())
    expect(uninstallButton()).toBeDisabled()
    expect(eraseBox()).toBeDisabled()
    expect(backupBox()).toBeDisabled()
    await user.click(uninstallButton())
    expect(onBackupData).toHaveBeenCalledTimes(1)
  })

  it('clears the failed backup message once the user changes the choice', async () => {
    var consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    var onBackupData = vi.fn().mockRejectedValue(new Error('picker closed'))
    var { user } = renderConfirm({ onBackupData })
    await user.click(eraseBox())
    await user.click(backupBox() as HTMLElement)
    await user.click(uninstallButton())
    await screen.findByRole('alert')

    await user.click(eraseBox())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    consoleError.mockRestore()
  })

  it('does not uninstall when cancelled while the backup is still saving', async () => {
    var { finishBackup, onBackupData } = backupStillSaving()
    var { user, onUninstall, onCancel } = renderConfirm({ onBackupData })
    await user.click(eraseBox())
    await user.click(backupBox() as HTMLElement)
    await user.click(uninstallButton())

    await user.click(screen.getByRole('button', { name: en('btn.cancel') }))
    expect(onCancel).toHaveBeenCalled()
    finishBackup()
    await new Promise((settle) => setTimeout(settle, 0))
    expect(onUninstall).not.toHaveBeenCalled()
  })
})
