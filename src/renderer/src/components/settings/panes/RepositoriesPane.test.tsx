// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import { setup } from '../../../test/harness'
import { makeCatalogPayload } from '../../../test/fixtures'
import type { ReleaseChannel, SourceRow } from '../../../data/types'
import { makeT } from '../../../i18n'
import { RepositoriesPane } from './RepositoriesPane'

const en = makeT('en')

function source(overrides: Partial<SourceRow>): SourceRow {
  return { url: 'github:Bespok3d/main-index', label: 'official', name: 'Official', trust: 'project', locked: true, enabled: true, status: 'ok', pluginCount: 5, error: null, reason: null, ...overrides }
}

function renderPane() {
  const payload = makeCatalogPayload([], {
    sources: [source({}), source({ url: 'github:other/repo', label: 'other', name: 'Other', trust: 'community', locked: false, pluginCount: 2 })],
  })

  return setup(<RepositoriesPane />, { withCatalog: true, b3d: { registry: { catalog: vi.fn().mockResolvedValue(payload) } } })
}

describe('RepositoriesPane', () => {
  it('toggles a source on and off through setSourceEnabled', async () => {
    const { user, b3d } = renderPane()
    const otherRow = (await screen.findByText('Other')).closest('.repo-row') as HTMLElement
    await user.click(within(otherRow).getByRole('switch'))
    expect(b3d.registry.setSourceEnabled).toHaveBeenCalledWith('github:other/repo', false)
  })

  it('lists the official source as locked', async () => {
    renderPane()
    expect(await screen.findByText('Official')).toBeInTheDocument()
  })

  it('lets the locked official source be toggled off (togglable, even when locked)', async () => {
    const { user, b3d } = renderPane()
    const officialRow = (await screen.findByText('Official')).closest('.repo-row') as HTMLElement
    expect(within(officialRow).getByText(/locked/i)).toBeInTheDocument()
    await user.click(within(officialRow).getByRole('switch'))
    expect(b3d.registry.setSourceEnabled).toHaveBeenCalledWith('github:Bespok3d/main-index', false)
  })

  it('offers no per-source remove control (sources are not removable, only toggled)', async () => {
    renderPane()
    await screen.findByText('Official')
    expect(screen.queryByRole('button', { name: /remove|delete/i })).toBeNull()
    expect(screen.getByRole('button', { name: /add/i })).toBeDisabled()
  })

  it('offers a GitHub sign-in on a source that failed for lack of access', async () => {
    const onConnectGitHub = vi.fn()
    const payload = makeCatalogPayload([], {
      sources: [source({ status: 'failed', reason: 'auth', error: 'Sign in to GitHub to load this private list' })],
    })
    const { user } = setup(<RepositoriesPane onConnectGitHub={onConnectGitHub} />, {
      withCatalog: true,
      b3d: { registry: { catalog: vi.fn().mockResolvedValue(payload) } },
    })
    await user.click(await screen.findByRole('button', { name: /sign in to github/i }))
    expect(onConnectGitHub).toHaveBeenCalled()
  })

  it('names a missing tier index and does not call an un-fetched source unsigned', async () => {
    const tierUrl = 'github:Bespok3d/main-index/index.json?ref=dev'
    const payload = makeCatalogPayload([], {
      sources: [source({
        url: tierUrl, label: tierUrl, name: 'Bespok3d Official Staging', status: 'failed',
        reason: 'notfound', error: 'HTTP 404: dev index not found',
      })],
    })
    setup(<RepositoriesPane />, { withCatalog: true, b3d: {
      registry: { catalog: vi.fn().mockResolvedValue(payload) }, gitHost: { isConnected: vi.fn().mockResolvedValue(true) },
    } })
    const row = (await screen.findByText('Bespok3d Official Staging')).closest('.repo-row') as HTMLElement

    expect(within(row).queryByText(tierUrl)).toBeNull()
    expect(within(row).getByText('The Staging list has not been published yet.')).toBeInTheDocument()
    expect(within(row).queryByRole('button', { name: /sign in to github/i })).toBeNull()
    expect(within(row).queryByText(/unsigned|project/i)).toBeNull()
  })

  it('does not present configured trust as verified while a source is disabled', async () => {
    const disabledSource = source({ status: 'disabled', enabled: false })
    const payload = makeCatalogPayload([], { sources: [disabledSource] })
    setup(<RepositoriesPane />, { withCatalog: true, b3d: { registry: { catalog: vi.fn().mockResolvedValue(payload) } } })
    const row = (await screen.findByText(disabledSource.name)).closest('.repo-row') as HTMLElement

    expect(within(row).queryByText(/project|unsigned|community/i)).toBeNull()
  })
})

describe('RepositoriesPane Live and Staging explanation', () => {
  const stagingUrl = 'github:Bespok3d/main-index/index.json?ref=dev'

  it('explains Live and Staging and points the Live app to the Staging app', async () => {
    renderPane()
    await screen.findByText('Official')
    expect(screen.getByText(en('repos.sources_hint'))).toBeInTheDocument()
    expect(screen.getByText(en('repos.staging_pointer'))).toBeInTheDocument()
  })

  it('explains Live and Staging without the pointer in the app that reads the Staging list', async () => {
    const payload = makeCatalogPayload([], { sources: [source({}), source({ url: stagingUrl, label: stagingUrl, name: 'Bespok3d Official Staging' })] })
    setup(<RepositoriesPane />, { withCatalog: true, b3d: { registry: { catalog: vi.fn().mockResolvedValue(payload) } } })
    await screen.findByText('Bespok3d Official Staging')
    expect(screen.getByText(en('repos.sources_hint'))).toBeInTheDocument()
    expect(screen.queryByText(en('repos.staging_pointer'))).toBeNull()
  })
})

describe('RepositoriesPane release channels', () => {
  it('persists the chosen primary channel through settings.set', async () => {
    const { user, b3d } = renderPane()
    const ltsRow = (await screen.findByText('LTS')).closest('.repo-chan-row') as HTMLElement
    await user.click(within(ltsRow).getByRole('button', { name: /set primary/i }))
    expect(b3d.settings.set).toHaveBeenCalledWith({ primaryReleaseChannel: 'lts' })
  })

  it('keeps Set primary off on a switched-off channel, so the primary is never a channel that is off', async () => {
    const newInstall = { primaryReleaseChannel: 'rc' as const, disabledChannels: ['testing', 'experiment'] as ReleaseChannel[] }
    setup(<RepositoriesPane />, { withCatalog: true, b3d: { settings: { get: vi.fn().mockResolvedValue(newInstall) } } })
    const testingRow = (await screen.findByText('Testing')).closest('.repo-chan-row') as HTMLElement
    expect(await within(testingRow).findByRole('switch', { checked: false })).toBeInTheDocument()
    expect(within(testingRow).getByRole('button', { name: /set primary/i })).toBeDisabled()
  })

  it('switches on a channel less stable than the primary', async () => {
    const newInstall = { primaryReleaseChannel: 'rc' as const, disabledChannels: ['testing', 'experiment'] as ReleaseChannel[] }
    const { user, b3d } = setup(<RepositoriesPane />, { withCatalog: true, b3d: { settings: { get: vi.fn().mockResolvedValue(newInstall) } } })
    const experimentRow = (await screen.findByText('Experiment')).closest('.repo-chan-row') as HTMLElement
    await user.click(await within(experimentRow).findByRole('switch', { checked: false }))
    expect(b3d.registry.setChannelEnabled).toHaveBeenCalledWith('experiment', true)
  })

  it('keeps the primary channel switched on', async () => {
    renderChannelSwitches(savedSettings('rc', []))
    const rcRow = await channelRow('RC')
    expect(await within(rcRow).findByRole('switch', { checked: true })).toBeDisabled()
  })

  it('switches a channel off through setChannelEnabled', async () => {
    const { user, b3d } = renderPane()
    const ltsRow = (await screen.findByText('LTS')).closest('.repo-chan-row') as HTMLElement
    await user.click(within(ltsRow).getByRole('switch'))
    expect(b3d.registry.setChannelEnabled).toHaveBeenCalledWith('lts', false)
  })
})

const ALL_CHANNEL_LABELS = ['LTS', 'Stable', 'RC', 'Testing', 'Experiment']

function savedSettings(primaryReleaseChannel: ReleaseChannel, disabledChannels: ReleaseChannel[]) {
  return { primaryReleaseChannel, disabledChannels }
}

function renderChannelSwitches(saved: ReturnType<typeof savedSettings>, savedAfterToggle?: ReturnType<typeof savedSettings>) {
  return setup(<RepositoriesPane />, {
    withCatalog: true,
    b3d: {
      settings: { get: vi.fn().mockResolvedValue(saved) },
      registry: { setChannelEnabled: vi.fn().mockResolvedValue(savedAfterToggle ?? saved) },
    },
  })
}

async function channelRow(label: string): Promise<HTMLElement> {
  return (await screen.findByText(label)).closest('.repo-chan-row') as HTMLElement
}

describe('RepositoriesPane channel switches', () => {
  it('shows every channel switch in its saved state', async () => {
    renderChannelSwitches(savedSettings('rc', ['testing', 'experiment']))
    const expectedOn = { LTS: true, Stable: true, RC: true, Testing: false, Experiment: false }
    await Promise.all(ALL_CHANNEL_LABELS.map(async (label) => {
      const row = await channelRow(label)
      const expected = expectedOn[label as keyof typeof expectedOn]
      expect(await within(row).findByRole('switch', { checked: expected })).toBeInTheDocument()
    }))
  })

  it('shows every switched-off channel as off and the rest as on when the saved list names several', async () => {
    renderChannelSwitches(savedSettings('stable', ['lts', 'rc']))
    expect(await within(await channelRow('LTS')).findByRole('switch', { checked: false })).toBeInTheDocument()
    expect(await within(await channelRow('RC')).findByRole('switch', { checked: false })).toBeInTheDocument()
    expect(await within(await channelRow('Testing')).findByRole('switch', { checked: true })).toBeInTheDocument()
    expect(await within(await channelRow('Experiment')).findByRole('switch', { checked: true })).toBeInTheDocument()
  })

  it('turning a switch off saves the channel in the disabled list and shows it off', async () => {
    const { user, b3d } = renderChannelSwitches(savedSettings('rc', []), savedSettings('rc', ['experiment']))
    const experimentRow = await channelRow('Experiment')
    await user.click(await within(experimentRow).findByRole('switch', { checked: true }))
    expect(b3d.registry.setChannelEnabled).toHaveBeenCalledTimes(1)
    expect(b3d.registry.setChannelEnabled).toHaveBeenCalledWith('experiment', false)
    expect(await within(experimentRow).findByRole('switch', { checked: false })).toBeInTheDocument()
  })

  it('turning a switch back on removes the channel from the disabled list and shows it on', async () => {
    const { user, b3d } = renderChannelSwitches(savedSettings('rc', ['testing', 'experiment']), savedSettings('rc', ['experiment']))
    const testingRow = await channelRow('Testing')
    await user.click(await within(testingRow).findByRole('switch', { checked: false }))
    expect(b3d.registry.setChannelEnabled).toHaveBeenCalledTimes(1)
    expect(b3d.registry.setChannelEnabled).toHaveBeenCalledWith('testing', true)
    expect(await within(testingRow).findByRole('switch', { checked: true })).toBeInTheDocument()
    expect(await within(await channelRow('Experiment')).findByRole('switch', { checked: false })).toBeInTheDocument()
  })

  it('locks the switch of whichever channel is primary, the stable channel included', async () => {
    renderChannelSwitches(savedSettings('stable', []))
    const stableRow = await channelRow('Stable')
    expect(await within(stableRow).findByRole('switch')).toBeDisabled()
    expect(within(await channelRow('LTS')).getByRole('switch')).toBeEnabled()
    expect(within(await channelRow('RC')).getByRole('switch')).toBeEnabled()
  })

  it('leaves the stable channel free to be switched off while another channel is primary', async () => {
    const { user, b3d } = renderChannelSwitches(savedSettings('rc', []), savedSettings('rc', ['stable']))
    const stableRow = await channelRow('Stable')
    const stableSwitch = await within(stableRow).findByRole('switch', { checked: true })
    expect(stableSwitch).toBeEnabled()
    await user.click(stableSwitch)
    expect(b3d.registry.setChannelEnabled).toHaveBeenCalledWith('stable', false)
  })

  it('moves the lock to the new primary when Set primary is used', async () => {
    const { user } = renderChannelSwitches(savedSettings('rc', []))
    const ltsRow = await channelRow('LTS')
    await user.click(await within(ltsRow).findByRole('button', { name: /set primary/i }))
    expect(within(ltsRow).getByRole('switch')).toBeDisabled()
    expect(within(await channelRow('RC')).getByRole('switch')).toBeEnabled()
  })

  it('never offers a switch-off on the primary, so at least one channel always stays on', async () => {
    renderChannelSwitches(savedSettings('lts', ['stable', 'rc', 'testing', 'experiment']))
    const ltsRow = await channelRow('LTS')
    expect(await within(ltsRow).findByRole('switch', { checked: true })).toBeDisabled()
  })
})

describe('a connected account with a failed source', () => {
  it('never sends the user back to Git Host for another source access failure', async () => {
    const payload = makeCatalogPayload([], {
      sources: [source({ status: 'failed', reason: 'auth', error: 'Access denied' })],
    })
    setup(<RepositoriesPane />, { withCatalog: true, b3d: {
      registry: { catalog: vi.fn().mockResolvedValue(payload) }, gitHost: { isConnected: vi.fn().mockResolvedValue(true) },
    } })

    expect(await screen.findByText('Access denied')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /sign in to github/i })).toBeNull()
  })

})
