// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { setup } from '../../../test/harness'
import { makeT } from '../../../i18n'
import { BlockNote } from './foot-notes'
import type { InstallBlock, InstallBlockReason } from './install-gate'

const en = makeT('en')

function blockFor(reason: InstallBlockReason, action?: 'configure'): InstallBlock {
  return { reason, brief: `brief of ${reason}`, detail: `detail of ${reason}`, action }
}

describe('BlockNote', () => {
  it.each(['settings_missing', 'port_taken', 'address_wrong', 'conflict', 'print_running', 'daemon_old'] as const)('says the %s line in its own words', (reason) => {
    setup(<BlockNote block={blockFor(reason)} onConfigure={vi.fn()} />)

    expect(screen.getByText(en(`panel.block.${reason}`))).toBeInTheDocument()
  })

  it('uses the brief when there is no printer, since that reason has no line of its own', () => {
    setup(<BlockNote block={blockFor('no_printer')} onConfigure={vi.fn()} />)

    expect(screen.getByText('brief of no_printer')).toBeInTheDocument()
  })

  it('keeps the detail behind More', async () => {
    var { user } = setup(<BlockNote block={blockFor('conflict')} onConfigure={vi.fn()} />)
    expect(screen.queryByText('detail of conflict')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: en('btn.more') }))

    expect(screen.getByText('detail of conflict')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: en('btn.less') })).toHaveAttribute('aria-expanded', 'true')
  })

  it('offers Configure only when the user can fix it in the settings', async () => {
    var onConfigure = vi.fn()
    var { user, rerender } = setup(<BlockNote block={blockFor('settings_missing', 'configure')} onConfigure={onConfigure} />)
    await user.click(screen.getByRole('button', { name: en('btn.configure') }))
    expect(onConfigure).toHaveBeenCalledTimes(1)
    rerender(<BlockNote block={blockFor('conflict')} onConfigure={onConfigure} />)

    expect(screen.queryByRole('button', { name: en('btn.configure') })).not.toBeInTheDocument()
  })
})
