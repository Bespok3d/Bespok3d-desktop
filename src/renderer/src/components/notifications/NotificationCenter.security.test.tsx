// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, screen, within } from '@testing-library/react'
import { setup } from '../../test/harness'
import { makeT } from '../../i18n'
import { makeCatalogPayload } from '../../test/fixtures'
import { NotificationCenter } from './NotificationCenter'

const en = makeT('en')

function renderCenter(unreadableAtStart: string[] = []) {
  const onOpenSettings = vi.fn()
  const rendered = setup(
    <NotificationCenter onOpenSettings={onOpenSettings} onOpenPlugin={vi.fn()} installedVersions={{}} installedSources={{}} />,
    {
      withCatalog: true,
      b3d: {
        registry: { catalog: vi.fn().mockResolvedValue(makeCatalogPayload([])) },
        gitHost: { unreadableSecrets: vi.fn().mockResolvedValue(unreadableAtStart) },
      },
    },
  )

  return { ...rendered, onOpenSettings }
}

beforeEach(() => localStorage.clear())

describe('a link the app did not open', () => {
  it('tells the user that only web links open', async () => {
    const { user, emit } = renderCenter()
    const bell = await screen.findByRole('button', { name: /notifications/i })

    act(() => emit.linkRefused({ link: 'file:///etc/passwd', reason: 'not-web' }))
    expect(await within(bell).findByText('1')).toBeInTheDocument()
    await user.click(bell)

    expect(await screen.findByText(en('notif.link_refused.title'))).toBeInTheDocument()
    expect(screen.getByText('file:///etc/passwd')).toBeInTheDocument()
  })

  it('keeps one notice for each refused link', async () => {
    const { emit } = renderCenter()
    const bell = await screen.findByRole('button', { name: /notifications/i })

    act(() => emit.linkRefused({ link: 'https://example.com/a', reason: 'open-failed' }))
    act(() => emit.linkRefused({ link: 'https://example.com/b', reason: 'open-failed' }))

    expect(await within(bell).findByText('2')).toBeInTheDocument()
  })

  it('never saves the link, and drops its marks at the next start', async () => {
    const { user, emit, unmount } = renderCenter()
    const bell = await screen.findByRole('button', { name: /notifications/i })
    act(() => emit.linkRefused({ link: 'https://example.com/?token=secret', reason: 'open-failed' }))
    await user.click(bell)
    await user.click(await screen.findByRole('button', { name: /^dismiss$/i }))
    expect(localStorage.getItem('b3d.noticeState')).not.toContain('token=secret')
    expect(JSON.parse(localStorage.getItem('b3d.noticeState') ?? '{}').dismissed).toHaveLength(1)
    unmount()

    renderCenter()
    await screen.findByRole('button', { name: /notifications/i })

    expect(JSON.parse(localStorage.getItem('b3d.noticeState') ?? '{}').dismissed).toEqual([])
  })
})

describe('a saved sign-in that cannot be read', () => {
  it('is reported at start and opens the sign-in pane', async () => {
    const { user, onOpenSettings } = renderCenter(['github-token'])
    const bell = await screen.findByRole('button', { name: /notifications/i })
    expect(await within(bell).findByText('1')).toBeInTheDocument()
    await user.click(bell)

    expect(await screen.findByText(en('notif.secret_unreadable.title'))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: en('notif.secret_unreadable.action') }))
    expect(onOpenSettings).toHaveBeenCalledWith('git-host')
  })

  it('leaves once the user signs in again', async () => {
    const { emit } = renderCenter(['github-token'])
    const bell = await screen.findByRole('button', { name: /notifications/i })
    await within(bell).findByText('1')

    act(() => emit.secretsUnreadable([]))

    expect(within(bell).queryByText('1')).toBeNull()
  })

  it('is counted again at start even when it was read in an earlier session', async () => {
    localStorage.setItem('b3d.noticeState', JSON.stringify({ read: ['secret-unreadable'], dismissed: [], seen: { 'secret-unreadable': 1 } }))
    renderCenter(['github-token'])
    const bell = await screen.findByRole('button', { name: /notifications/i })

    expect(await within(bell).findByText('1')).toBeInTheDocument()
  })

  it('cannot be dismissed while the sign-in is still broken', async () => {
    const { user } = renderCenter(['github-token'])
    await user.click(await screen.findByRole('button', { name: /notifications/i }))
    await screen.findByText(en('notif.secret_unreadable.title'))

    expect(screen.queryByRole('button', { name: /^dismiss$/i })).toBeNull()
  })
})
