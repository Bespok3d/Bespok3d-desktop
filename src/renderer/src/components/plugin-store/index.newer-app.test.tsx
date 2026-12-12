// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
// Items this app is too old for are left out of the store. The store has to name them and offer the
// way to get them: the app's own updater first, the website when the updater cannot help.
import { describe, it, expect, vi } from 'vitest'
import { act, screen } from '@testing-library/react'
import { setup } from '../../test/harness'
import { makeIndexEntry, makeCatalogPayload, makePrinter } from '../../test/fixtures'
import type { NeedsNewerApp } from '../../../../main/registry/model'
import { PluginStore } from '.'

const OFFERED_PLUGIN = makeIndexEntry({ name: 'demo-a', title: 'Alpha', version: '1.0.0' })
const HELD_BACK: NeedsNewerApp[] = [{ name: 'camera', version: '2.0.0', minAppVersion: '0.9.0' }, { name: 'camera', version: '2.1.0', minAppVersion: '0.9.0' }]
const NEEDED_LINE = 'These need a newer Bespok3d: camera.'

function storeHolding(needsNewerApp: NeedsNewerApp[]) {
  var catalog = vi.fn().mockResolvedValue(makeCatalogPayload([OFFERED_PLUGIN], { needsNewerApp }))

  return setup(<PluginStore printer={makePrinter({ status: 'managed' })} grouped={false} />, { withCatalog: true, b3d: { registry: { catalog } } })
}

describe('items that need a newer app', () => {
  it('names each held-back item once and offers to update the app', async () => {
    const { user, b3d } = storeHolding(HELD_BACK)

    expect(await screen.findByText(NEEDED_LINE)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Update Bespok3d' }))

    expect(b3d.appUpdate.checkNow).toHaveBeenCalled()
  })

  it('points at the update the app found', async () => {
    const { user, emit } = storeHolding(HELD_BACK)
    await user.click(await screen.findByRole('button', { name: 'Update Bespok3d' }))

    act(() => emit.updateAvailable({ version: '0.9.0', action: 'autoInstall', releaseNotesMarkdown: '' }))

    expect(screen.getByText('Bespok3d 0.9.0 is available. Bespok3d tells you when it is ready to install.')).toBeTruthy()
  })

  it('offers the website when the version found is still too old for every held-back item', async () => {
    const { user, emit } = storeHolding(HELD_BACK)
    await user.click(await screen.findByRole('button', { name: 'Update Bespok3d' }))

    act(() => emit.updateAvailable({ version: '0.8.0', action: 'autoInstall', releaseNotesMarkdown: '' }))

    expect(screen.getByRole('button', { name: 'Open bespok3d.app' })).toBeTruthy()
  })

  it('offers the website when the updater cannot help', async () => {
    const { user, emit, b3d } = storeHolding(HELD_BACK)
    await user.click(await screen.findByRole('button', { name: 'Update Bespok3d' }))

    act(() => emit.updateError({ problem: 'noFeed', detail: 'This build has no release feed to check' }))
    await user.click(screen.getByRole('button', { name: 'Open bespok3d.app' }))

    expect(b3d.appUpdate.openWebsite).toHaveBeenCalled()
  })

  it('offers the website when the updater finds nothing newer', async () => {
    const { user, emit } = storeHolding(HELD_BACK)
    await user.click(await screen.findByRole('button', { name: 'Update Bespok3d' }))

    act(() => emit.upToDate('0.7.8'))

    expect(screen.getByRole('button', { name: 'Open bespok3d.app' })).toBeTruthy()
  })

  it('keeps the update offer when a background check answers before any click', async () => {
    const { emit } = storeHolding(HELD_BACK)
    await screen.findByText(NEEDED_LINE)

    act(() => emit.updateError({ problem: 'unreachable', detail: 'fetch failed' }))

    expect(screen.getByRole('button', { name: 'Update Bespok3d' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Open bespok3d.app' })).toBeNull()
  })

  it('shows nothing when every item fits this app', async () => {
    storeHolding([])

    expect(await screen.findByText('Alpha')).toBeTruthy()
    expect(screen.queryByText(NEEDED_LINE)).toBeNull()
  })
})
