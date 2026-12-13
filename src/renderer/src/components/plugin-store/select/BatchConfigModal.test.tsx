// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { act, screen, within } from '@testing-library/react'
import { setup } from '../../../test/harness'
import { makePlugin } from '../../../test/fixtures'
import { BatchConfigModal } from './BatchConfigModal'
import { AddressCheckPrinterContext } from '../config/address-check-printer'
import { settingFields } from '../../../data/setting-fields'

function noop() {}

const LOCATION_PLUGIN = makePlugin({
  id: 'spoolman', title: 'Spoolman',
  config: [{ key: 'SPOOLMAN_LOCATION', label: 'Location', type: 'text', scope: 'printer', required: true }],
})

describe('BatchConfigModal required capture', () => {
  const plugins = [
    makePlugin({ id: 'first', title: 'First', config: [
      { key: 'SERVER', label: 'First server', type: 'text', scope: 'global', required: true },
      { key: 'OPTIONAL', label: 'Optional', type: 'text', scope: 'global', default: 'kept' },
    ] }),
    makePlugin({ id: 'second', title: 'Second', config: [
      { key: 'SERVER', label: 'Second server', type: 'text', scope: 'global', required: true },
    ] }),
  ]

  it('keeps matching field keys separate and shows optional settings prefilled with their default', async () => {
    const onConfirm = vi.fn()
    const { user } = setup(<BatchConfigModal plugins={plugins} savedVars={{}} busy={false} onCancel={noop} onConfirm={onConfirm} />)
    const install = screen.getByRole('button', { name: 'Install 2' })
    expect(install).toBeDisabled()
    const [firstServer, optional] = within(screen.getByText('First').closest('.batch-config-group') as HTMLElement).getAllByRole('textbox')
    expect(optional).toHaveValue('kept')
    await user.type(firstServer, 'first.local')
    expect(install).toBeDisabled()
    await user.type(within(screen.getByText('Second').closest('.batch-config-group') as HTMLElement).getByRole('textbox'), 'second.local')
    await user.click(install)
    expect(onConfirm).toHaveBeenCalledWith({ first: { SERVER: 'first.local', OPTIONAL: 'kept' }, second: { SERVER: 'second.local' } })
  })

  it('tells an update which optional settings are new, with the good news note', () => {
    const newOptional = plugins[0].config?.filter((field) => field.key === 'OPTIONAL') ?? []
    setup(<BatchConfigModal plugins={plugins} savedVars={{}} newOptionalFields={{ first: newOptional }} busy={false} onCancel={noop} onConfirm={noop} />)
    const firstGroup = screen.getByText('First').closest('.batch-config-group') as HTMLElement
    expect(within(firstGroup).getByRole('note')).toHaveTextContent('Good news')
    expect(within(firstGroup).getByRole('note')).toHaveTextContent('New options: Optional.')
    expect(within(screen.getByText('Second').closest('.batch-config-group') as HTMLElement).queryByRole('note')).not.toBeInTheDocument()
  })

  it('cancels without sending values', async () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    const { user } = setup(<BatchConfigModal plugins={plugins} savedVars={{}} busy={false} onCancel={onCancel} onConfirm={onConfirm} />)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalledOnce()
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('blocks a required URL until its address is usable', async () => {
    const urlPlugin = makePlugin({ id: 'url', config: [{ key: 'SERVER', label: 'Server', type: 'url', scope: 'global', required: true }] })
    const { user } = setup(<BatchConfigModal plugins={[urlPlugin]} savedVars={{}} busy={false} onCancel={noop} onConfirm={noop} />)
    const install = screen.getByRole('button', { name: 'Install 1' })
    await user.type(screen.getByRole('textbox'), 'server.local:8000')
    expect(install).toBeDisabled()
    await user.selectOptions(screen.getByRole('combobox'), 'http')
    expect(install).toBeEnabled()
  })
})

describe('BatchConfigModal web port another UI holds', () => {
  const mainsail = makePlugin({ id: 'mainsail', title: 'Mainsail', config: [{ key: 'MAINSAIL_PORT', label: 'Port', type: 'http-port', scope: 'global', default: '81' }] })

  it('refuses a port an installed UI holds and says which one, until a free port is typed', async () => {
    const onConfirm = vi.fn()
    const { user } = setup(<BatchConfigModal plugins={[mainsail]} savedVars={{}} installedPortHolders={[{ pluginId: 'fluidd', port: 80, title: 'Fluidd' }]} busy={false} onCancel={noop} onConfirm={onConfirm} />)
    const install = screen.getByRole('button', { name: 'Install 1' })
    expect(install).toBeEnabled()
    const port = screen.getByRole('spinbutton')
    await user.clear(port)
    await user.type(port, '80')
    expect(screen.getByText('Port 80 is already used by Fluidd. Pick another port.')).toBeInTheDocument()
    expect(install).toBeDisabled()
    await user.clear(port)
    await user.type(port, '82')
    expect(screen.queryByText(/already used by/)).not.toBeInTheDocument()
    await user.click(install)
    expect(onConfirm).toHaveBeenCalledWith({ mainsail: { MAINSAIL_PORT: '82' } })
  })
})

describe('BatchConfigModal scope treatment', () => {
  it('renders no scope control when the flow threads no scope choices', () => {
    setup(
      <BatchConfigModal plugins={[LOCATION_PLUGIN]} savedVars={{}} busy={false} onCancel={noop} onConfirm={noop} />,
    )
    expect(screen.queryByText('All printers')).not.toBeInTheDocument()
    expect(screen.queryByText('This printer')).not.toBeInTheDocument()
  })

  it('presets each field from the threaded choice and reports a flip', async () => {
    var onScopeChange = vi.fn()
    var { user } = setup(
      <BatchConfigModal
        plugins={[LOCATION_PLUGIN]} savedVars={{}} busy={false}
        scopes={{ SPOOLMAN_LOCATION: 'printer' }} onScopeChange={onScopeChange}
        onCancel={noop} onConfirm={noop}
      />,
    )
    expect(screen.getByRole('button', { name: 'This printer' })).toHaveClass('active')
    await user.click(screen.getByRole('button', { name: 'All printers' }))
    expect(onScopeChange).toHaveBeenCalledWith('SPOOLMAN_LOCATION', 'global')
  })
})

describe('BatchConfigModal host checked at its own port', () => {
  const pandaBreath = makePlugin({ id: 'panda-breath', title: 'Panda Breath', config: settingFields([
    { key: 'PANDA_HOST', label: 'Host', type: 'address', scope: 'global', required: true },
    { key: 'PANDA_PORT', label: 'Port', type: 'number', scope: 'global', default: '80' },
  ], undefined) })

  it('asks the printer at the port the printer already runs the plugin on', async () => {
    const askPrinterToReach = vi.fn().mockResolvedValue({ asked: true, httpCode: 200 })
    setup(
      <AddressCheckPrinterContext.Provider value="printer-1">
        <BatchConfigModal
          plugins={[pandaBreath]} savedVars={{}} purpose="update" busy={false} onCancel={noop} onConfirm={noop}
          knownValues={{ 'panda-breath': { PANDA_HOST: '192.0.2.50', PANDA_PORT: '8080' } }}
        />
      </AddressCheckPrinterContext.Provider>,
      { b3d: { net: { askPrinterToReach } } },
    )

    await act(async () => { await new Promise((settled) => setTimeout(settled, 700)) })

    expect(askPrinterToReach).toHaveBeenCalledWith('printer-1', 'http://192.0.2.50:8080')
  })
})
