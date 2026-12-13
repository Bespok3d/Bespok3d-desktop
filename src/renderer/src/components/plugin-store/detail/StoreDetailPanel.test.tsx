// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { setup } from '../../../test/harness'
import { makeCatalogPayload, makeIndexEntry, makeInstallLog, makePlugin, makePrinter, makeSource } from '../../../test/fixtures'
import type { ChannelPrefs } from '../../common/hooks/useChannelPrefs'
import { StoreDetailPanel } from './StoreDetailPanel'
import type { TabRequest } from './StoreDetailPanel'

const LIVE_URL = 'github:Bespok3d/main-index/index.json'
const PRERELEASE_URL = 'github:Bespok3d/main-index/index.json?ref=dev'

const channelPrefs: ChannelPrefs = { primary: 'stable', disabledChannels: [], prefs: {}, ceilingFor: () => 'experiment', setPref: vi.fn(), clearPref: vi.fn() }

const plugin = makePlugin({ id: 'demo', sources: [
  makeSource({ registryUrl: LIVE_URL, version: '1.0.0' }),
  makeSource({ registryUrl: PRERELEASE_URL, label: 'Bespok3d Official prerelease', version: '1.1.0-pre', channel: 'testing' }),
] })

function twoListCatalog() {
  const live = makeIndexEntry({ name: 'demo', registry_url: LIVE_URL, download_url: 'https://live.example/demo.b3' })
  const prerelease = makeIndexEntry({ name: 'demo', registry_url: PRERELEASE_URL, download_url: 'https://prerelease.example/demo.b3' })

  return makeCatalogPayload([{ ...live, variants: [live, prerelease] }])
}

function renderInstalledFromLive(tabRequest: TabRequest | null = null, prefs: ChannelPrefs = channelPrefs) {
  const install = vi.fn().mockResolvedValue({ installedIds: ['demo'], log: makeInstallLog('demo') })
  const harness = setup(
    <StoreDetailPanel
      plugin={plugin} printer={makePrinter({ installedSources: { demo: LIVE_URL } })}
      view={{ installedIds: ['demo'], installedVersions: { demo: '1.0.0' }, deactivatedIds: [] }}
      channelPrefs={prefs} printActive={false} blockedActions={[]}
      onOperationDone={vi.fn()} catalogPlugins={[plugin]} tabRequest={tabRequest} onSelectPlugin={vi.fn()} onTabRequest={vi.fn()}
    />,
    { withCatalog: true, b3d: { registry: { catalog: vi.fn().mockResolvedValue(twoListCatalog()) }, store: { install } } },
  )

  return { ...harness, install }
}

describe('opening a plugin with an update from another list', () => {
  it('installs the offered build, not the installed one again, when opened without a notice', async () => {
    const { user, install } = renderInstalledFromLive()
    const installButton = screen.getByRole('button', { name: /Update|Switch version/ })
    await user.click(installButton)

    expect(document.querySelector('.panel-sources .source-row.selected')).toHaveTextContent('Bespok3d Official prerelease')
    await user.click(installButton)

    expect(install).toHaveBeenCalledWith('printer-1', 'demo', undefined, [], PRERELEASE_URL, 'testing')
  })

  it('opens on the offered build when the notice named a variant the plugin no longer offers', () => {
    renderInstalledFromLive({ id: 'demo', tab: 'versions', variantKey: `${PRERELEASE_URL}::experiment`, nonce: 1 })

    expect(document.querySelector('.panel-sources .source-row.selected')).toHaveTextContent('Bespok3d Official prerelease')
  })
})

describe('a plugin with its own channel', () => {
  it('goes back to the default channel with "Use my default"', async () => {
    const clearPref = vi.fn()
    const overridden: ChannelPrefs = { ...channelPrefs, prefs: { demo: 'experiment' }, clearPref }
    const { user } = renderInstalledFromLive({ id: 'demo', tab: 'versions', nonce: 1 }, overridden)
    await user.click(screen.getByRole('button', { name: 'Use my default' }))

    expect(clearPref).toHaveBeenCalledWith('demo')
  })
})

describe('the "Update automatically" switch', () => {
  it('saves the plugin in the settings list of auto-updated plugins', async () => {
    const { user, b3d } = renderInstalledFromLive()
    await user.click(screen.getByRole('switch', { name: 'Update automatically' }))

    await waitFor(() => expect(b3d.settings.set).toHaveBeenCalledWith({ autoUpdatePlugins: ['demo'] }))
    expect(screen.getByRole('switch', { name: 'Update automatically' }).getAttribute('aria-checked')).toBe('true')
  })
})
