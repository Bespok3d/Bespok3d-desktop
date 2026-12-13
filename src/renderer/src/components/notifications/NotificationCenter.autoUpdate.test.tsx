// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import { setup } from '../../test/harness'
import { makeT } from '../../i18n'
import { makeCatalogPayload, makeIndexEntry } from '../../test/fixtures'
import type { NotificationPrefs } from '../../../../main/settings'
import type { AutoUpdateOutcome } from '../auto-update/outcome'
import { NotificationCenter } from './NotificationCenter'

const en = makeT('en')
const ALL_ON: NotificationPrefs = { channelUpdates: true, newPlugins: true, updateAvailable: true, autoUpdateDone: true }
const DEMO = makeIndexEntry({ name: 'demo', title: 'Demo Plugin', version: '1.0.0' })
const DONE: AutoUpdateOutcome = { printerId: 'printer-1', pluginId: 'demo', version: '1.0.0', ok: true }
const FAILED: AutoUpdateOutcome = { printerId: 'printer-1', pluginId: 'demo', version: '1.0.0', ok: false, error: 'not enough space' }

function renderCenter(autoUpdateOutcomes: AutoUpdateOutcome[], notifications: NotificationPrefs) {
  const onOpenPlugin = vi.fn()
  const rendered = setup(
    <NotificationCenter onOpenSettings={vi.fn()} onOpenPlugin={onOpenPlugin} installedVersions={{ demo: '1.0.0' }} installedSources={{}} autoUpdateOutcomes={autoUpdateOutcomes} />,
    { withCatalog: true, b3d: { registry: { catalog: vi.fn().mockResolvedValue(makeCatalogPayload([DEMO])) }, settings: { get: vi.fn().mockResolvedValue({ notifications }) } } },
  )

  return { ...rendered, onOpenPlugin }
}

async function openBell(user: ReturnType<typeof setup>['user']) {
  await user.click(await screen.findByRole('button', { name: en('notif.bell') }))
}

function markCatalogSeen() {
  localStorage.setItem('b3d.newPluginsSeen', JSON.stringify(['demo']))
  localStorage.setItem('b3d.channelVersionsSeen', JSON.stringify({ 'demo:rc': '1.0.0' }))
}

beforeEach(markCatalogSeen)

describe('automatic update notices', () => {
  it('shows the finished notice and Open opens the plugin', async () => {
    const { user, onOpenPlugin } = renderCenter([DONE], ALL_ON)
    await openBell(user)
    expect(await screen.findByText(en('notif.auto_update.done.title', { name: 'Demo Plugin' }))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: en('notif.auto_update.done.action') }))
    expect(onOpenPlugin).toHaveBeenCalledWith('demo', undefined)
  })

  it('hides the finished notice while "automatic update done" is off', async () => {
    const { user } = renderCenter([DONE], { ...ALL_ON, autoUpdateDone: false })
    await openBell(user)
    expect(await screen.findByText(en('notif.empty'))).toBeInTheDocument()
  })

  it('shows the failed notice with its reason even while "automatic update done" is off', async () => {
    const { user, onOpenPlugin } = renderCenter([FAILED], { ...ALL_ON, autoUpdateDone: false })
    await openBell(user)
    expect(await screen.findByText(en('notif.auto_update.failed.title', { name: 'Demo Plugin' }))).toBeInTheDocument()
    expect(screen.getByText(en('notif.auto_update.failed.body', { version: '1.0.0', error: 'not enough space' }))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: en('notif.auto_update.failed.action') }))
    expect(onOpenPlugin).toHaveBeenCalledWith('demo', undefined)
  })
})
