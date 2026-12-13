// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { screen, waitFor, act, within } from '@testing-library/react'
import { setup } from '../../test/harness'
import { makeT } from '../../i18n'
import { makeIndexEntry, makePrinter, makeCapabilities, makeInstallLog } from '../../test/fixtures'
import { PluginStore } from '.'

const en = makeT('en')
const OFFICIAL_URL = 'github:Bespok3d/main-index/index.json'
const PRINTER_ID = 'printer-1'

function managedStore() {
  return <PluginStore printer={makePrinter({ status: 'managed' })} grouped={false} />
}

function storeOptions(entry = makeIndexEntry({ name: 'demo', title: 'Alpha' }), extra: Record<string, unknown> = {}) {
  return { withCatalog: true, catalog: [entry], ...extra }
}

async function cardOf(title: string): Promise<HTMLElement> {
  const heading = await screen.findByText(title)

  return heading.closest('.card') as HTMLElement
}

function startPrint(emit: { printState: (event: { printerId: string; blockedActions: string[]; at: number }) => void }) {
  act(() => emit.printState({ printerId: PRINTER_ID, blockedActions: ['install'], at: Date.now() }))
}

function endPrint(emit: { printState: (event: { printerId: string; blockedActions: string[]; at: number }) => void }) {
  act(() => emit.printState({ printerId: PRINTER_ID, blockedActions: [], at: Date.now() }))
}

type InstallOutcome = { installedIds: string[]; log: ReturnType<typeof makeInstallLog> }

function deferredInstall() {
  var finishers: Array<(outcome: InstallOutcome) => void> = []
  function start() {
    return new Promise<InstallOutcome>((resolve) => finishers.push(resolve))
  }
  function finish(outcome: InstallOutcome) {
    finishers.forEach((resolve) => resolve(outcome))
  }

  return { start, finish }
}

async function queueFromCard(user: ReturnType<typeof setup>['user'], title: string) {
  await user.click(await cardOf(title))
  await user.click(await screen.findByRole('button', { name: en('btn.queue_install') }))
  await user.click(screen.getAllByRole('button', { name: en('btn.close') })[0])
}

describe('a card installs and updates by itself', () => {
  it('Install on the card calls the install with the plugin and its variant, and shows the live step', async () => {
    var install = vi.fn(() => new Promise<never>(() => undefined))
    var { user, emit } = setup(managedStore(), storeOptions(undefined, { b3d: { store: { install } } }))
    var card = await cardOf('Alpha')
    await user.click(within(card).getByRole('button', { name: en('btn.install') }))

    expect(install).toHaveBeenCalledWith(PRINTER_ID, 'demo', {}, [], OFFICIAL_URL, 'stable')
    act(() => emit.pluginProgress({ printerId: PRINTER_ID, pluginId: 'demo', step: { kind: 'app', key: 'sending' } }))
    expect(within(card).getByText(en('progress.sending'))).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows the finished install on the card afterwards', async () => {
    var install = vi.fn().mockResolvedValue({ installedIds: ['demo'], log: makeInstallLog('demo') })
    var { user } = setup(managedStore(), storeOptions(undefined, { b3d: { store: { install } } }))
    var card = await cardOf('Alpha')
    await user.click(within(card).getByRole('button', { name: en('btn.install') }))

    await waitFor(() => expect(within(card).getByText(en('store.card.just_installed', { version: '1.0.0' }))).toBeInTheDocument())
  })

  it('Update on the card runs the update of the installed plugin', async () => {
    var install = vi.fn(() => new Promise<never>(() => undefined))
    var capabilities = vi.fn().mockResolvedValue(makeCapabilities({ demo: '0.9.0' }))
    var { user } = setup(managedStore(), storeOptions(undefined, { b3d: { store: { install, capabilities } } }))
    var card = await cardOf('Alpha')
    await user.click(await within(card).findByRole('button', { name: en('btn.update') }))

    expect(install).toHaveBeenCalledWith(PRINTER_ID, 'demo', {}, [], OFFICIAL_URL, 'stable')
  })

  it('a failed install shows Details on the card, which opens the error', async () => {
    var install = vi.fn().mockRejectedValue(new Error('boom'))
    var { user } = setup(managedStore(), storeOptions(undefined, { b3d: { store: { install } } }))
    var card = await cardOf('Alpha')
    await user.click(within(card).getByRole('button', { name: en('btn.install') }))
    await user.click(await within(card).findByRole('button', { name: en('btn.details') }))

    expect(await screen.findByText(en('install_error.title', { name: 'Alpha' }))).toBeInTheDocument()
  })
})

describe('a card with a required setting missing', () => {
  const needsServer = makeIndexEntry({ name: 'demo', title: 'Alpha', config: [{ key: 'SERVER', label: 'Server', type: 'text', required: true }] })

  it('asks for it first and installs with the entered value', async () => {
    var install = vi.fn(() => new Promise<never>(() => undefined))
    var { user } = setup(managedStore(), storeOptions(needsServer, { b3d: { store: { install } } }))
    var card = await cardOf('Alpha')
    await user.click(within(card).getByRole('button', { name: en('btn.install') }))

    expect(install).not.toHaveBeenCalled()
    expect(within(card).getByText(en('store.card.waiting_settings'))).toBeInTheDocument()
    const form = screen.getByRole('dialog')
    await user.type(within(form).getByRole('textbox'), 'http://spool.local')
    await user.click(within(form).getByRole('button', { name: en('btn.install') }))

    expect(install).toHaveBeenCalledWith(PRINTER_ID, 'demo', { SERVER: 'http://spool.local' }, [], OFFICIAL_URL, 'stable')
  })

  it('cancelling the form installs nothing and the card goes back to its button', async () => {
    var install = vi.fn()
    var { user } = setup(managedStore(), storeOptions(needsServer, { b3d: { store: { install } } }))
    var card = await cardOf('Alpha')
    await user.click(within(card).getByRole('button', { name: en('btn.install') }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: en('btn.cancel') }))

    expect(install).not.toHaveBeenCalled()
    expect(within(card).getByRole('button', { name: en('btn.install') })).toBeInTheDocument()
  })
})

describe('the card and the panel of one plugin share one install', () => {
  it('an install started on the card shows its step in the open panel, and the panel cannot start a second one', async () => {
    var install = vi.fn(() => new Promise<never>(() => undefined))
    var { user, emit } = setup(managedStore(), storeOptions(undefined, { b3d: { store: { install } } }))
    var card = await cardOf('Alpha')
    await user.click(within(card).getByRole('button', { name: en('btn.install') }))
    act(() => emit.pluginProgress({ printerId: PRINTER_ID, pluginId: 'demo', step: { kind: 'app', key: 'sending' } }))
    await user.click(within(card).getByText(en('progress.sending')))

    expect(await screen.findAllByText(en('progress.sending'))).not.toHaveLength(0)
    expect(install).toHaveBeenCalledTimes(1)
  })
})

describe('installing while a print runs', () => {
  it('the panel primary queues the install, shows the note, and cancel removes it', async () => {
    var install = vi.fn().mockResolvedValue({ installedIds: ['demo'], log: makeInstallLog('demo') })
    var { user, emit } = setup(managedStore(), storeOptions(undefined, { b3d: { store: { install } } }))
    var card = await cardOf('Alpha')
    startPrint(emit)
    await user.click(card)
    await user.click(await screen.findByRole('button', { name: en('btn.queue_install') }))

    expect(screen.getByText(en('panel.queue.note'))).toBeInTheDocument()
    expect(install).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: en('btn.remove_from_queue') }))

    expect(screen.queryByText(en('panel.queue.note'))).not.toBeInTheDocument()
    endPrint(emit)
    expect(install).not.toHaveBeenCalled()
  })

  it('a queued install runs when the print ends', async () => {
    var install = vi.fn().mockResolvedValue({ installedIds: ['demo'], log: makeInstallLog('demo') })
    var { user, emit } = setup(managedStore(), storeOptions(undefined, { b3d: { store: { install } } }))
    var card = await cardOf('Alpha')
    startPrint(emit)
    await user.click(card)
    await user.click(await screen.findByRole('button', { name: en('btn.queue_install') }))
    expect(install).not.toHaveBeenCalled()
    endPrint(emit)

    await waitFor(() => expect(install).toHaveBeenCalledWith(PRINTER_ID, 'demo', undefined, [], OFFICIAL_URL, 'stable'))
  })

  it('queued installs run one after another', async () => {
    var firstInstall = deferredInstall()
    var install = vi.fn()
      .mockImplementationOnce(firstInstall.start)
      .mockResolvedValue({ installedIds: ['beta'], log: makeInstallLog('beta') })
    var entries = [makeIndexEntry({ name: 'alpha', title: 'Alpha' }), makeIndexEntry({ name: 'beta', title: 'Beta' })]
    var { user, emit } = setup(managedStore(), { withCatalog: true, catalog: entries, b3d: { store: { install } } })
    startPrint(emit)
    await queueFromCard(user, 'Alpha')
    await queueFromCard(user, 'Beta')
    endPrint(emit)
    await waitFor(() => expect(install).toHaveBeenCalledTimes(1))
    expect(install.mock.calls[0][1]).toBe('alpha')
    act(() => firstInstall.finish({ installedIds: ['alpha'], log: makeInstallLog('alpha') }))

    await waitFor(() => expect(install).toHaveBeenCalledTimes(2))
    expect(install.mock.calls[1][1]).toBe('beta')
  })
})
