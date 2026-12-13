// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import { setup } from '../../../test/harness'
import { makeIndexEntry, makePrinter } from '../../../test/fixtures'
import { makeT } from '../../../i18n'
import type { Printer } from '../../../data/types'
import { AutoUpdatePane } from './AutoUpdatePane'

const en = makeT('en')

function renderPane(autoUpdatePlugins: string[], selectedPrinter: Printer | null = null) {
  var onOpenPlugin = vi.fn()
  var harness = setup(<AutoUpdatePane selectedPrinter={selectedPrinter} onOpenPlugin={onOpenPlugin} />, {
    withCatalog: true,
    catalog: [makeIndexEntry({ name: 'wled', title: 'WLED', category: 'ui' })],
    b3d: { settings: { get: vi.fn().mockResolvedValue({ autoUpdatePlugins, primaryReleaseChannel: 'rc', disabledChannels: [] }) } },
  })

  return { ...harness, onOpenPlugin }
}

async function rowFor(name: string): Promise<HTMLElement> {
  return (await screen.findByText(name)).closest('.auto-update-row') as HTMLElement
}

describe('AutoUpdatePane', () => {
  it('says so when no plugin updates itself', async () => {
    renderPane([])

    expect(await screen.findByText(en('set.auto_update.empty_title'))).toBeInTheDocument()
    expect(screen.getByText(en('set.auto_update.empty_body'))).toBeInTheDocument()
  })

  it('does not say none while the saved list is still being read', async () => {
    setup(<AutoUpdatePane selectedPrinter={null} onOpenPlugin={vi.fn()} />, {
      b3d: { settings: { get: vi.fn().mockReturnValue(new Promise(() => {})) } },
    })

    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.queryByText(en('set.auto_update.empty_title'))).not.toBeInTheDocument()
  })

  it('lists a plugin with its channel and the version on the selected printer', async () => {
    var row: HTMLElement
    renderPane(['wled'], makePrinter({ installedVersions: { wled: '1.4.0' } }))

    row = await rowFor('WLED')
    expect(within(row).getByRole('img', { name: en('chan.rc') })).toBeInTheDocument()
    expect(within(row).getByText('v1.4.0')).toBeInTheDocument()
    expect(screen.queryByText(en('set.auto_update.empty_title'))).not.toBeInTheDocument()
  })

  it('shows no version when the selected printer does not have the plugin', async () => {
    renderPane(['wled'], makePrinter({ installedVersions: {} }))

    expect(within(await rowFor('WLED')).queryByText(/^v\d/)).not.toBeInTheDocument()
  })

  it('switching a plugin off saves the list without it and empties the pane', async () => {
    var { user, b3d } = renderPane(['wled'])

    await user.click(within(await rowFor('WLED')).getByRole('switch', { name: en('set.auto_update.turn_off', { name: 'WLED' }) }))

    await waitFor(() => expect(b3d.settings.set).toHaveBeenCalledWith({ autoUpdatePlugins: [] }))
    expect(screen.getByText(en('set.auto_update.empty_title'))).toBeInTheDocument()
  })

  it('Open asks to show the plugin in the store', async () => {
    var { user, onOpenPlugin } = renderPane(['wled'])

    await user.click(within(await rowFor('WLED')).getByRole('button', { name: en('btn.open') }))

    expect(onOpenPlugin).toHaveBeenCalledWith('wled')
  })

  it('a plugin missing from the lists still shows by its id, so it can be switched off, with nothing to open', async () => {
    var row: HTMLElement
    renderPane(['gone-plugin'])

    row = await rowFor('gone-plugin')
    expect(within(row).getByRole('switch')).toBeInTheDocument()
    expect(within(row).queryByRole('button', { name: en('btn.open') })).not.toBeInTheDocument()
  })
})
