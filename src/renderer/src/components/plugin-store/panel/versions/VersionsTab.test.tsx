// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { setup } from '../../../../test/harness'
import { makePlugin, makeSource } from '../../../../test/fixtures'
import { VersionsTab } from './VersionsTab'

const STABLE = makeSource({ version: '1.0.0', channel: 'stable' })
const TESTING = makeSource({ version: '1.2.0', channel: 'testing' })
const EXPERIMENT = makeSource({ version: '1.3.0', channel: 'experiment' })
const SIDELOADED = makeSource({ version: '0.9.0', channel: 'experiment', local: true, trust: 'any', registryUrl: 'local', label: 'This computer' })
const BUNDLED = makeSource({ version: '0.8.0', channel: 'stable', local: true, trust: 'project', registryUrl: 'bundled', label: 'Bundled' })

function renderTab(overrides: Partial<ComponentProps<typeof VersionsTab>> = {}) {
  const props: ComponentProps<typeof VersionsTab> = {
    plugin: makePlugin({ sources: [STABLE, TESTING, EXPERIMENT] }),
    installed: {}, ceiling: 'stable', primaryChannel: 'stable', disabledChannels: ['testing', 'experiment'],
    onSelect: vi.fn(), onSelectVariant: vi.fn(), onChannelPref: vi.fn(), onResetChannelPref: vi.fn(),
    ...overrides,
  }

  return { props, ...setup(<VersionsTab {...props} />) }
}

function versionRows(): HTMLElement[] {
  return within(screen.getByRole('radiogroup', { name: 'Available versions' })).getAllByRole('radio')
}

function rowVersions(): string[] {
  return versionRows().map((row) => row.querySelector('.source-version')?.textContent ?? '')
}

describe('versions on switched-off channels', () => {
  it('sit behind "Show all versions", which brings them back newest first', async () => {
    const { user } = renderTab()
    expect(rowVersions()).toEqual(['v1.0.0'])
    await user.click(screen.getByRole('button', { name: 'Show all versions (2 hidden)' }))
    expect(rowVersions()).toEqual(['v1.3.0', 'v1.2.0', 'v1.0.0'])
    await user.click(screen.getByRole('button', { name: 'Hide switched-off channels' }))
    expect(rowVersions()).toEqual(['v1.0.0'])
  })

  it('keep the row the tab opened on listed after the choice moves off it', () => {
    const { props, rerender } = renderTab({ selectedKey: `${TESTING.registryUrl}::testing` })
    rerender(<VersionsTab {...props} selectedKey={`${STABLE.registryUrl}::stable`} />)
    expect(rowVersions()).toEqual(['v1.2.0', 'v1.0.0'])
  })

  it('drop the channel filter when the switched-off rows hide again, so it does not come back with them', async () => {
    const { user } = renderTab()
    await user.click(screen.getByRole('button', { name: 'Show all versions (2 hidden)' }))
    await user.click(within(screen.getByRole('group', { name: 'Filter by channel' })).getByRole('button', { name: /Experiment/ }))
    await user.click(screen.getByRole('button', { name: 'Hide switched-off channels' }))
    await user.click(screen.getByRole('button', { name: 'Show all versions (2 hidden)' }))
    expect(rowVersions()).toEqual(['v1.3.0', 'v1.2.0', 'v1.0.0'])
  })

  it('offer no "Show all" button when nothing is hidden', () => {
    renderTab({ disabledChannels: [] })
    expect(screen.queryByRole('button', { name: /Show all versions/ })).toBeNull()
  })
})

describe('what Install picks', () => {
  it('names the version and tags its row', () => {
    renderTab({ disabledChannels: [], ceiling: 'testing' })
    expect(screen.getByText('Install will pick v1.2.0')).toBeTruthy()
    const tagged = versionRows().filter((row) => within(row).queryByText('Install picks this'))
    expect(tagged.map((row) => row.querySelector('.source-version')?.textContent)).toEqual(['v1.2.0'])
  })

  it('names a packaged upstream build the same way its row does', () => {
    const upstream = makeSource({ version: '0.1.7', swVersion: '2.3.0', channel: 'stable' })
    renderTab({ plugin: makePlugin({ sources: [upstream] }) })
    const rowLabel = versionRows()[0].querySelector('.source-version')?.textContent
    expect(screen.getByText(`Install will pick ${rowLabel}`)).toBeTruthy()
  })
})

describe('the channel this plugin follows', () => {
  it('saves the picked channel for this plugin and selects what that channel installs', async () => {
    const { user, props } = renderTab({ disabledChannels: [] })
    await user.click(within(screen.getByRole('radiogroup', { name: 'Channel for this plugin' })).getByRole('radio', { name: /Testing/ }))
    expect(props.onChannelPref).toHaveBeenCalledWith('testing')
    expect(props.onSelectVariant).toHaveBeenCalledWith(TESTING)
  })

  it('saves nothing when the user clicks the channel the plugin already follows', async () => {
    const { user, props } = renderTab({ disabledChannels: [] })
    await user.click(within(screen.getByRole('radiogroup', { name: 'Channel for this plugin' })).getByRole('radio', { name: /Stable/ }))
    expect(props.onChannelPref).not.toHaveBeenCalled()
    expect(props.onSelectVariant).not.toHaveBeenCalled()
  })

  it('still shows a followed channel the user switched off, as the current choice that cannot be picked again', () => {
    renderTab({ ceiling: 'testing', channelOverride: 'testing' })
    const followed = within(screen.getByRole('radiogroup', { name: 'Channel for this plugin' })).getByRole('radio', { name: /Testing/ })
    expect(followed.className).toContain('active')
    expect((followed as HTMLButtonElement).disabled).toBe(true)
  })

  it('offers "Use my default" only when this plugin has its own channel', () => {
    renderTab()
    expect(screen.queryByRole('button', { name: 'Use my default' })).toBeNull()
  })

  it('goes back to the default channel and selects what it installs', async () => {
    const { user, props } = renderTab({ ceiling: 'experiment', channelOverride: 'experiment', disabledChannels: [] })
    await user.click(screen.getByRole('button', { name: 'Use my default' }))
    expect(props.onResetChannelPref).toHaveBeenCalled()
    expect(props.onSelectVariant).toHaveBeenCalledWith(STABLE)
  })
})

describe('a .b3 file on this machine', () => {
  it('shows as Local, stays visible on a switched-off channel, and can be removed', async () => {
    const onRemoveLocal = vi.fn()
    const { user } = renderTab({ plugin: makePlugin({ sources: [STABLE, SIDELOADED] }), onRemoveLocal })
    const localRow = versionRows().find((row) => row.textContent?.includes('v0.9.0'))
    expect(localRow?.querySelector('.chan-mark[data-tone="experiment"]')).toBeTruthy()
    expect(localRow?.querySelector('.local-badge')).toBeTruthy()
    expect(within(localRow as HTMLElement).queryByText('This computer')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Remove this file from the app' }))
    expect(onRemoveLocal).toHaveBeenCalled()
  })

  it('keeps arrow keys pressed on the trash button away from the version choice', async () => {
    const onSelect = vi.fn()
    const { user } = renderTab({ plugin: makePlugin({ sources: [STABLE, SIDELOADED] }), onRemoveLocal: vi.fn(), onSelect })
    screen.getByRole('button', { name: 'Remove this file from the app' }).focus()
    await user.keyboard('{ArrowDown}')
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('offers no trash on a build that ships inside the app', () => {
    renderTab({ plugin: makePlugin({ sources: [STABLE, BUNDLED] }), onRemoveLocal: vi.fn() })
    expect(rowVersions()).toEqual(['v1.0.0', 'v0.8.0'])
    expect(screen.queryByRole('button', { name: 'Remove this file from the app' })).toBeNull()
  })
})

describe('keyboard use of the list', () => {
  it('moves the selection with the arrow keys and wraps at the ends', async () => {
    const onSelect = vi.fn()
    const { user } = renderTab({ disabledChannels: [], selectedKey: `${STABLE.registryUrl}::stable`, onSelect })
    versionRows()[2].focus()
    await user.keyboard('{ArrowDown}')
    expect(onSelect).toHaveBeenLastCalledWith(`${EXPERIMENT.registryUrl}::experiment`)
  })

  it('wraps from the first row to the last going up', async () => {
    const onSelect = vi.fn()
    const { user } = renderTab({ disabledChannels: [], selectedKey: `${EXPERIMENT.registryUrl}::experiment`, onSelect })
    versionRows()[0].focus()
    await user.keyboard('{ArrowUp}')
    expect(onSelect).toHaveBeenLastCalledWith(`${STABLE.registryUrl}::stable`)
  })
})
