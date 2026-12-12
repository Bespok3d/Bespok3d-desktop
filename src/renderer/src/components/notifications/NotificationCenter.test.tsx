// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import { setup } from '../../test/harness'
import { makeT } from '../../i18n'
import { addRebootNotice, rebootNotices, removeRebootNotice } from '../../data/active-watch/reboot-notices'
import { makeAdapterInfo, makeCatalogPayload, makeIndexEntry } from '../../test/fixtures'
import type { IndexEntry, SourceRow } from '../../data/types'
import { NotificationCenter } from './NotificationCenter'

function authFailedSource(): SourceRow {
  return { url: 'github:Bespok3d/main-index/index.json', label: 'official', name: 'Official', trust: 'project', locked: true, enabled: true, status: 'failed', pluginCount: 0, error: 'Sign in to GitHub to load this private list', reason: 'auth' }
}

const en = makeT('en')

function renderCenter(sources: SourceRow[], plugins: IndexEntry[] = [], installedVersions: Record<string, string> = {}, installedSources: Record<string, string> = {}, adapters: AdapterInfo[] = []) {
  const onOpenSettings = vi.fn()
  const onOpenPlugin = vi.fn()
  const payload = makeCatalogPayload(plugins, { sources })
  const printers = { adaptersList: vi.fn().mockResolvedValue(adapters) }
  const rendered = setup(
    <NotificationCenter onOpenSettings={onOpenSettings} onOpenPlugin={onOpenPlugin} installedVersions={installedVersions} installedSources={installedSources} />,
    { withCatalog: true, b3d: { registry: { catalog: vi.fn().mockResolvedValue(payload) }, printers } },
  )

  return { ...rendered, onOpenSettings, onOpenPlugin }
}

beforeEach(() => localStorage.clear())
afterEach(() => rebootNotices().forEach((notice) => removeRebootNotice(notice.printerId, notice.noticeId)))

describe('NotificationCenter', () => {
  it('badges the bell and routes the sign-in action to the git host pane', async () => {
    const { user, onOpenSettings } = renderCenter([authFailedSource()])
    const bell = await screen.findByRole('button', { name: /notifications/i })
    expect(await within(bell).findByText('1')).toBeInTheDocument()
    await user.click(bell)
    await user.click(await screen.findByRole('button', { name: /sign in to github/i }))
    expect(onOpenSettings).toHaveBeenCalledWith('git-host')
  })

  it('shows an empty state and no badge when nothing needs attention', async () => {
    const ok: SourceRow = { ...authFailedSource(), status: 'ok', reason: null, error: null, pluginCount: 3 }
    const { user } = renderCenter([ok])
    const bell = await screen.findByRole('button', { name: /notifications/i })
    await user.click(bell)
    expect(await screen.findByText(/all caught up/i)).toBeInTheDocument()
    expect(within(bell).queryByText('1')).toBeNull()
  })

  it('marking a notice read clears the badge but keeps it listed', async () => {
    const { user } = renderCenter([authFailedSource()])
    const bell = await screen.findByRole('button', { name: /notifications/i })
    expect(await within(bell).findByText('1')).toBeInTheDocument()
    await user.click(bell)
    await user.click(await screen.findByRole('button', { name: /mark as read/i }))
    expect(within(bell).queryByText('1')).toBeNull()
    expect(screen.getByText(/private plugin sources/i)).toBeInTheDocument()
  })

  it('dismissing a notice removes it and reaches the empty state', async () => {
    const { user } = renderCenter([authFailedSource()])
    const bell = await screen.findByRole('button', { name: /notifications/i })
    await within(bell).findByText('1')
    await user.click(bell)
    await user.click(await screen.findByRole('button', { name: /^dismiss$/i }))
    expect(await screen.findByText(/all caught up/i)).toBeInTheDocument()
  })

  it('opens the plugin from an update notice with Update now', async () => {
    const { user, onOpenPlugin } = renderCenter(
      [],
      [makeIndexEntry({ name: 'spoolman', title: 'Spoolman', version: '0.2.0' })],
      { spoolman: '0.1.0' },
    )
    const bell = await screen.findByRole('button', { name: /notifications/i })
    expect(await within(bell).findByText('1')).toBeInTheDocument()
    await user.click(bell)
    await user.click(await screen.findByRole('button', { name: /update now/i }))
    expect(onOpenPlugin).toHaveBeenCalledWith('spoolman', undefined)
  })

  it('re-arms the auth notice on mount so a still-broken state shows unread again', async () => {
    localStorage.setItem('b3d.noticeState', JSON.stringify({ read: ['sources-need-auth'], dismissed: [], seen: {} }))
    const { user } = renderCenter([authFailedSource()])
    const bell = await screen.findByRole('button', { name: /notifications/i })
    expect(await within(bell).findByText('1')).toBeInTheDocument()
    await user.click(bell)
    expect(screen.getByText(/just now/i)).toBeInTheDocument()
  })

  it('dismiss all clears every notice at once', async () => {
    const { user } = renderCenter([authFailedSource()])
    const bell = await screen.findByRole('button', { name: /notifications/i })
    await within(bell).findByText('1')
    await user.click(bell)
    await user.click(await screen.findByRole('button', { name: /dismiss all/i }))
    expect(await screen.findByText(/all caught up/i)).toBeInTheDocument()
  })
})

const LIVE_URL = 'github:Bespok3d/main-index/index.json'
const DEV_URL = `${LIVE_URL}?ref=dev`

function loadedList(url: string, name: string): SourceRow {
  return { ...authFailedSource(), url, name, status: 'ok', reason: null, error: null }
}

describe('the notice of an update from another list', () => {
  it('opens the plugin on Versions with that list selected', async () => {
    const live = makeIndexEntry({ registry_url: LIVE_URL, version: '1.0.0' })
    const dev = makeIndexEntry({ registry_url: DEV_URL, version: '1.1.0-pre' })
    const lists = [loadedList(LIVE_URL, 'Bespok3d Official'), loadedList(DEV_URL, 'Bespok3d Official prerelease')]
    const { user, onOpenPlugin } = renderCenter(lists, [{ ...live, variants: [live, dev] }], { demo: '1.0.0' }, { demo: LIVE_URL })
    await user.click(await screen.findByRole('button', { name: /notifications/i }))
    await user.click(await screen.findByRole('button', { name: /update now/i }))

    expect(onOpenPlugin).toHaveBeenCalledWith('demo', { tab: 'versions', variantKey: `${DEV_URL}::stable` })
  })

  it('shows the name of the offering list in bold inside the message', async () => {
    const live = makeIndexEntry({ registry_url: LIVE_URL, version: '1.0.0' })
    const dev = makeIndexEntry({ registry_url: DEV_URL, version: '1.1.0-pre' })
    const lists = [loadedList(LIVE_URL, 'Bespok3d Official'), loadedList(DEV_URL, 'Bespok3d Official prerelease')]
    const { user } = renderCenter(lists, [{ ...live, variants: [live, dev] }], { demo: '1.0.0' }, { demo: LIVE_URL })
    await user.click(await screen.findByRole('button', { name: /notifications/i }))

    const listName = await screen.findByText('Bespok3d Official prerelease')
    expect(listName.tagName).toBe('STRONG')
    expect(listName.parentElement?.textContent).toBe(en('notif.update.other_list_body', { list: 'Bespok3d Official prerelease', name: 'Demo Plugin', installed: '1.0.0', version: '1.1.0-pre' }))
  })
})

const JUNIOR_REBOOT = { printerId: 'p1', printerName: 'Junior', noticeId: 'notice-1', rebootedAt: Date.now() - 20 * 60 * 1000 }

describe('the notice of a printer that restarted itself', () => {
  it('says the printer restarted itself because its screen was stuck, and when', async () => {
    addRebootNotice(JUNIOR_REBOOT)
    const { user } = renderCenter([])
    await user.click(await screen.findByRole('button', { name: /notifications/i }))
    expect(await screen.findByText(en('notif.screen_stuck_reboot.title', { name: 'Junior' }))).toBeInTheDocument()
    expect(screen.getByText(en('notif.screen_stuck_reboot.body'))).toBeInTheDocument()
    expect(screen.getByText('20m ago')).toBeInTheDocument()
  })

  it('goes away when dismissed', async () => {
    addRebootNotice(JUNIOR_REBOOT)
    const { user } = renderCenter([])
    await user.click(await screen.findByRole('button', { name: /notifications/i }))
    await user.click(await screen.findByRole('button', { name: /^dismiss$/i }))
    expect(await screen.findByText(/all caught up/i)).toBeInTheDocument()
  })
})

const U1_UPDATE = makeAdapterInfo({ id: 'snapmaker-u1', title: 'Snapmaker U1', version: '1.2.0', offer: { kind: 'update', version: '1.3.0' } })

describe('the notice of an adapter update', () => {
  it('swaps the adapter only when the user presses the update button', async () => {
    const { user, b3d } = renderCenter([], [], {}, {}, [U1_UPDATE])
    await user.click(await screen.findByRole('button', { name: /notifications/i }))
    expect(b3d.printers.adapterApplyOffer).not.toHaveBeenCalled()

    await user.click(await screen.findByRole('button', { name: en('notif.adapter_update.action', { name: 'Snapmaker U1' }) }))
    expect(b3d.printers.adapterApplyOffer).toHaveBeenCalledWith('snapmaker-u1')
  })

  it('cannot be dismissed, so the user always gets the final say', async () => {
    const { user } = renderCenter([], [], {}, {}, [U1_UPDATE])
    await user.click(await screen.findByRole('button', { name: /notifications/i }))

    expect(await screen.findByText(en('notif.adapter_update.title', { name: 'Snapmaker U1' }))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^dismiss$/i })).toBeNull()
  })
})

function renderFailingUpdate() {
  const printers = { adaptersList: vi.fn().mockResolvedValue([U1_UPDATE]), adapterApplyOffer: vi.fn().mockRejectedValue(new Error('offline')) }
  vi.spyOn(console, 'error').mockImplementation(() => undefined)

  return setup(<NotificationCenter onOpenSettings={vi.fn()} onOpenPlugin={vi.fn()} installedVersions={{}} installedSources={{}} />, {
    withCatalog: true,
    b3d: { registry: { catalog: vi.fn().mockResolvedValue(makeCatalogPayload([])) }, printers },
  })
}

describe('a failed press on an adapter update', () => {
  afterEach(() => vi.restoreAllMocks())

  it('tells the user the adapter was not changed and keeps the update to press again', async () => {
    const { user } = renderFailingUpdate()
    await user.click(await screen.findByRole('button', { name: /notifications/i }))
    await user.click(await screen.findByRole('button', { name: en('notif.adapter_update.action', { name: 'Snapmaker U1' }) }))
    await user.click(await screen.findByRole('button', { name: /notifications/i }))

    expect(await screen.findByText(en('notif.adapter_apply_failed.title', { name: 'Snapmaker U1' }))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: en('notif.adapter_update.action', { name: 'Snapmaker U1' }) })).toBeInTheDocument()
  })
})
