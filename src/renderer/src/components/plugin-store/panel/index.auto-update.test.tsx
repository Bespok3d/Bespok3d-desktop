// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { setup } from '../../../test/harness'
import { makeT } from '../../../i18n'
import { makePlugin, makeSource, makeIndexEntry } from '../../../test/fixtures'
import { PluginPanel } from '.'

const en = makeT('en')

function renderPanel(installed: boolean, onAutoUpdateChange = vi.fn()) {
  const plugin = makePlugin({ id: 'demo', sources: [makeSource({ registryUrl: 'url-a', version: '1.1.0' })] })

  return setup(
    <PluginPanel plugin={plugin} installed={installed} hasUpdate={false} printerId="printer-1"
      installedSource={installed ? 'url-a' : undefined} installedChannel={installed ? 'stable' : undefined}
      installedVersion={installed ? '1.0.0' : undefined} allInstalledIds={installed ? ['demo'] : []}
      autoUpdate={false} onAutoUpdateChange={onAutoUpdateChange} onClose={vi.fn()} onOperationDone={vi.fn()} />,
    { withCatalog: true, catalog: [makeIndexEntry({ name: 'demo' })] },
  )
}

describe('the "Update automatically" switch in the detail window', () => {
  it('turns automatic updates on for this plugin', async () => {
    const onAutoUpdateChange = vi.fn()
    const { user } = renderPanel(true, onAutoUpdateChange)
    const autoSwitch = screen.getByRole('switch', { name: en('panel.auto.label') })
    expect(autoSwitch.getAttribute('aria-checked')).toBe('false')
    expect(screen.getByText(en('panel.auto.hint'))).toBeTruthy()
    await user.click(autoSwitch)
    expect(onAutoUpdateChange).toHaveBeenCalledWith(true)
  })

  it('is not offered before the plugin is installed', () => {
    renderPanel(false)
    expect(screen.queryByRole('switch', { name: en('panel.auto.label') })).toBeNull()
  })
})

describe('the footer button for a newer version on the installed channel', () => {
  it('reads Update, even before the store flags an update', () => {
    renderPanel(true)
    expect(screen.getByRole('button', { name: en('btn.update') })).toBeTruthy()
  })
})
