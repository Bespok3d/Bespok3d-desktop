// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { setup } from '../../test/harness'
import { makeAdapterInfo } from '../../test/fixtures'
import { makeT } from '../../i18n'
import { AddPrinter } from './index'
import type { NetworkDevice } from '../../data/printerDiscovery'

const en = makeT('en')

function device(): NetworkDevice {
  return { id: 'dev-1', host: 'u1.local', ip: '192.0.2.5', model: 'Snapmaker U1', vendor: 'Snapmaker', service: '_klipper._tcp', services: ['_klipper._tcp'] }
}

describe('AddPrinter manual entry', () => {
  it('builds and adds a manual printer with the custom-SSH preference', async () => {
    var onAdd = vi.fn()
    var { user } = setup(
      <AddPrinter initialTab="manual" discovered={[]} existingPrinters={[]} onAdd={onAdd} onClose={vi.fn()} />,
    )

    await user.type(await screen.findByPlaceholderText(en('add.ip_placeholder')), '192.0.2.9')
    await user.type(screen.getByPlaceholderText(en('add.nick_placeholder')), 'Workshop U1')
    await user.selectOptions(screen.getByRole('combobox'), 'snapmaker-u1')
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: en('add.submit') }))

    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ ip: '192.0.2.9', nick: 'Workshop U1', customSshCredentials: true }))
  })

  it('keeps Add disabled until the required fields are filled', async () => {
    setup(<AddPrinter initialTab="manual" discovered={[]} existingPrinters={[]} onAdd={vi.fn()} onClose={vi.fn()} />)
    expect(await screen.findByRole('button', { name: en('add.submit') })).toBeDisabled()
  })

  it('pre-fills no adapter, so Add stays off until the user picks one', async () => {
    var { user } = setup(<AddPrinter initialTab="manual" discovered={[]} existingPrinters={[]} onAdd={vi.fn()} onClose={vi.fn()} />)

    await user.type(await screen.findByPlaceholderText(en('add.ip_placeholder')), '192.0.2.9')
    await user.type(screen.getByPlaceholderText(en('add.nick_placeholder')), 'Bench')

    expect(screen.getByRole('combobox')).toHaveDisplayValue(en('add.adapter_choose'))
    expect(screen.getByRole('button', { name: en('add.submit') })).toBeDisabled()
  })
})

describe('AddPrinter tab reset', () => {
  it('clears a typed manual IP when the tab is switched away and back', async () => {
    var { user } = setup(
      <AddPrinter initialTab="manual" discovered={[]} existingPrinters={[]} onAdd={vi.fn()} onClose={vi.fn()} />,
    )

    await user.type(await screen.findByPlaceholderText(en('add.ip_placeholder')), '192.0.2.9')
    await user.click(screen.getByRole('button', { name: /Scan/ }))
    await user.click(screen.getByRole('button', { name: /Manual/ }))

    expect(screen.getByPlaceholderText(en('add.ip_placeholder'))).toHaveValue('')
  })
})

describe('AddPrinter discovery pick', () => {
  it('adds a picked discovered printer carrying its address', async () => {
    var onAdd = vi.fn()
    var { user } = setup(
      <AddPrinter initialTab="scan" initialPickedId="dev-1" discovered={[device()]} existingPrinters={[]} onAdd={onAdd} onClose={vi.fn()} />,
    )

    await user.type(await screen.findByPlaceholderText(en('add.nick_label')), 'Bench')
    await user.click(screen.getByRole('button', { name: en('add.submit') }))

    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ ip: '192.0.2.5', model: 'Snapmaker U1', nick: 'Bench' }))
  })
})

describe('AddPrinter while the adapter list loads', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it('shows the wait, the same as First Run, until the list arrives', () => {
    var adaptersList = vi.fn().mockReturnValue(new Promise(() => undefined))
    var { container } = setup(
      <AddPrinter initialTab="manual" discovered={[]} existingPrinters={[]} onAdd={vi.fn()} onClose={vi.fn()} />,
      { b3d: { printers: { adaptersList } } },
    )

    expect(container.ownerDocument.querySelector('.panel-spinner')).toBeInTheDocument()
    expect(screen.queryByPlaceholderText(en('add.ip_placeholder'))).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: en('btn.cancel') })).toBeEnabled()
    expect(screen.getByRole('button', { name: en('add.submit') })).toBeDisabled()
  })

  it('says the list could not be read, and Retry reads it again', async () => {
    var logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    var adaptersList = vi.fn().mockResolvedValue([makeAdapterInfo()]).mockRejectedValueOnce(new Error('unreadable manifest'))
    var { user } = setup(
      <AddPrinter initialTab="manual" discovered={[]} existingPrinters={[]} onAdd={vi.fn()} onClose={vi.fn()} />,
      { b3d: { printers: { adaptersList } } },
    )

    expect(await screen.findByText(en('add.adapters_unreadable'))).toBeInTheDocument()
    expect(logged).toHaveBeenCalledWith('[adapters] the adapter list could not be read', 'unreadable manifest')

    await user.click(screen.getByRole('button', { name: en('btn.retry') }))

    expect(await screen.findByPlaceholderText(en('add.ip_placeholder'))).toBeInTheDocument()
  })
})
