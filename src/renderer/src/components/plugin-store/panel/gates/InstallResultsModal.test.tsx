// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import { setup } from '../../../../test/harness'
import { makeT } from '../../../../i18n'
import { InstallResultsModal, type InstallResult } from './InstallResultsModal'

const en = makeT('en')

const okResult: InstallResult = { pluginId: 'spoolman', title: 'Spoolman', category: 'filament', version: '1.2.0', channel: 'stable', ok: true }
const failedResult: InstallResult = { pluginId: 'camera', title: 'USB Camera', category: 'camera', version: '0.4.1', channel: 'testing', ok: false, message: 'The printer did not answer.' }

describe('InstallResultsModal', () => {
  it('lists an ok row and a failed row, each with its own wording and version', () => {
    const { container } = setup(<InstallResultsModal results={[okResult, failedResult]} onClose={vi.fn()} />)
    const rows = container.ownerDocument.querySelectorAll('.batch-list > li')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveAttribute('data-ok', 'true')
    expect(within(rows[0] as HTMLElement).getByText(en('batch.row.ok'))).toBeInTheDocument()
    expect(within(rows[0] as HTMLElement).getByText('1.2.0')).toBeInTheDocument()
    expect(rows[1]).toHaveAttribute('data-ok', 'false')
    expect(within(rows[1] as HTMLElement).getByText('The printer did not answer.')).toBeInTheDocument()
  })

  it('counts the ok rows in the title of a batch', () => {
    setup(<InstallResultsModal results={[okResult, failedResult]} onClose={vi.fn()} />)
    expect(screen.getByText(en('batch.summary.title', { ok: 1, total: 2 }))).toBeInTheDocument()
  })

  it('names the plugin in the title of a single result, ok or failed', () => {
    const ok = setup(<InstallResultsModal results={[okResult]} onClose={vi.fn()} />)
    expect(screen.getByText(en('batch.single.ok', { name: 'Spoolman' }))).toBeInTheDocument()
    ok.unmount()
    setup(<InstallResultsModal results={[failedResult]} onClose={vi.fn()} />)
    expect(screen.getByText(en('batch.single.failed', { name: 'USB Camera' }))).toBeInTheDocument()
  })

  it('offers Open on each row only when the caller can open a plugin', async () => {
    const onOpen = vi.fn()
    const { unmount } = setup(<InstallResultsModal results={[okResult]} onClose={vi.fn()} />)
    expect(screen.queryByRole('button', { name: en('btn.open') })).toBeNull()
    unmount()
    const withOpen = setup(<InstallResultsModal results={[okResult]} onClose={vi.fn()} onOpen={onOpen} />)
    await withOpen.user.click(screen.getByRole('button', { name: en('btn.open') }))
    expect(onOpen).toHaveBeenCalledWith('spoolman')
  })
})
