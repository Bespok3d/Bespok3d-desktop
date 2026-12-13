// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, within, waitFor } from '@testing-library/react'
import { setup } from '../../test/harness'
import { makeT } from '../../i18n'
import { makeCatalogPayload, makeIndexEntry } from '../../test/fixtures'
import type { IndexEntry } from '../../data/types'
import type { NotificationPrefs } from '../../../../main/settings'
import { NotificationCenter } from './NotificationCenter'
import { announceNotificationPrefs } from './notification-prefs'

const en = makeT('en')
const ALL_ON: NotificationPrefs = { channelUpdates: true, newPlugins: true, updateAvailable: true, autoUpdateDone: true }

function renderCenter(plugins: IndexEntry[], installedVersions: Record<string, string> = {}, notifications: NotificationPrefs = ALL_ON) {
  const onOpenPlugin = vi.fn()
  const rendered = setup(
    <NotificationCenter onOpenSettings={vi.fn()} onOpenPlugin={onOpenPlugin} installedVersions={installedVersions} installedSources={{}} />,
    { withCatalog: true, b3d: { registry: { catalog: vi.fn().mockResolvedValue(makeCatalogPayload(plugins)) }, settings: { get: vi.fn().mockResolvedValue({ notifications }) } } },
  )

  return { ...rendered, onOpenPlugin }
}

const DEMO = makeIndexEntry({ name: 'demo', title: 'Demo Plugin', version: '1.0.0' })
const FRESH = makeIndexEntry({ name: 'fresh', title: 'Fresh Plugin', tagline: 'Just arrived', version: '1.0.0' })
const DEMO_NEWER = makeIndexEntry({ name: 'demo', title: 'Demo Plugin', version: '1.1.0' })

function seenBefore(pluginIds: string[], versions: Record<string, string>) {
  localStorage.setItem('b3d.newPluginsSeen', JSON.stringify(pluginIds))
  localStorage.setItem('b3d.channelVersionsSeen', JSON.stringify(versions))
}

async function openBell(user: ReturnType<typeof setup>['user']) {
  await user.click(await screen.findByRole('button', { name: en('notif.bell') }))
}

beforeEach(() => localStorage.clear())

describe('the first run', () => {
  it('records the whole catalog as seen and shows no notice', async () => {
    const { user } = renderCenter([DEMO, FRESH])
    await waitFor(() => expect(JSON.parse(localStorage.getItem('b3d.newPluginsSeen') ?? 'null')).toEqual(expect.arrayContaining(['demo', 'fresh'])))
    expect(JSON.parse(localStorage.getItem('b3d.channelVersionsSeen') ?? '{}')).toEqual({ 'demo:rc': '1.0.0', 'fresh:rc': '1.0.0' })
    await openBell(user)
    expect(await screen.findByText(en('notif.empty'))).toBeInTheDocument()
  })
})

describe('a plugin new in the store', () => {
  it('shows the card with the plugin, and Open opens it', async () => {
    seenBefore(['demo'], { 'demo:rc': '1.0.0' })
    const { user, onOpenPlugin } = renderCenter([DEMO, FRESH])
    await openBell(user)
    const card = (await screen.findByText('Fresh Plugin')).closest('article') as HTMLElement
    expect(within(card).getByText(en('notice.new_plugin.eyebrow'))).toBeInTheDocument()
    expect(within(card).getByText('Just arrived')).toBeInTheDocument()
    await user.click(within(card).getByRole('button', { name: en('btn.open') }))
    expect(onOpenPlugin).toHaveBeenCalledWith('fresh', undefined)
  })

  it('goes away when dismissed', async () => {
    seenBefore(['demo'], { 'demo:rc': '1.0.0' })
    const { user } = renderCenter([DEMO, FRESH])
    await openBell(user)
    const card = (await screen.findByText('Fresh Plugin')).closest('article') as HTMLElement
    await user.click(within(card).getByRole('button', { name: en('btn.dismiss') }))
    expect(screen.queryByText('Fresh Plugin')).toBeNull()
  })

  it('shows nothing while the "new plugins" choice is off', async () => {
    seenBefore(['demo'], { 'demo:rc': '1.0.0' })
    const { user } = renderCenter([DEMO, FRESH], {}, { ...ALL_ON, newPlugins: false })
    await openBell(user)
    expect(await screen.findByText(en('notif.empty'))).toBeInTheDocument()
  })
})

describe('a newer version on the followed channel of a plugin the printer does not have', () => {
  it('shows one notice that opens the plugin', async () => {
    seenBefore(['demo'], { 'demo:rc': '1.0.0' })
    const { user, onOpenPlugin } = renderCenter([DEMO_NEWER])
    await openBell(user)
    expect(await screen.findByText(en('notif.channel_update.title', { name: 'Demo Plugin' }))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: en('notif.channel_update.action') }))
    expect(onOpenPlugin).toHaveBeenCalledWith('demo', undefined)
  })

  it('is left to the update notice when the printer has the plugin', async () => {
    seenBefore(['demo'], { 'demo:rc': '1.0.0' })
    const { user } = renderCenter([DEMO_NEWER], { demo: '1.0.0' })
    await openBell(user)
    expect(await screen.findByRole('button', { name: en('notif.update.action') })).toBeInTheDocument()
    expect(screen.queryByText(en('notif.channel_update.title', { name: 'Demo Plugin' }))).toBeNull()
  })

  it('shows nothing while the "channel updates" choice is off', async () => {
    seenBefore(['demo'], { 'demo:rc': '1.0.0' })
    const { user } = renderCenter([DEMO_NEWER], {}, { ...ALL_ON, channelUpdates: false })
    await openBell(user)
    expect(await screen.findByText(en('notif.empty'))).toBeInTheDocument()
  })
})

describe('the "update available" choice', () => {
  it('hides the update notice when off and shows it when on', async () => {
    seenBefore(['demo'], { 'demo:rc': '1.0.0' })
    const off = renderCenter([DEMO_NEWER], { demo: '1.0.0' }, { ...ALL_ON, updateAvailable: false })
    await openBell(off.user)
    expect(await screen.findByText(en('notif.empty'))).toBeInTheDocument()
    off.unmount()
    const on = renderCenter([DEMO_NEWER], { demo: '1.0.0' })
    await openBell(on.user)
    expect(await screen.findByRole('button', { name: en('notif.update.action') })).toBeInTheDocument()
  })

  it('follows a choice saved in Settings while the app runs', async () => {
    seenBefore(['demo'], { 'demo:rc': '1.0.0' })
    const { user } = renderCenter([DEMO_NEWER], { demo: '1.0.0' })
    await openBell(user)
    expect(await screen.findByRole('button', { name: en('notif.update.action') })).toBeInTheDocument()
    announceNotificationPrefs({ ...ALL_ON, updateAvailable: false })
    await waitFor(() => expect(screen.queryByRole('button', { name: en('notif.update.action') })).toBeNull())
  })
})
