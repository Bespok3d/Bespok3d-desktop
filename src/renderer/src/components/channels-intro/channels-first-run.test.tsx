// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import { setup } from '../../test/harness'
import { makeT } from '../../i18n'
import type { ReleaseChannel } from '../../data/types'
import { CHANNEL_ORDER } from '../../data/catalog/bundled'
import { ChannelsFirstRun } from './ChannelsFirstRun'

const en = makeT('en')
const EVERY_CHANNEL: ReleaseChannel[] = ['lts', 'stable', 'rc', 'testing', 'experiment']

function renderFirstRun(enabledChannels: ReleaseChannel[], defaultChannel: ReleaseChannel) {
  var onSave = vi.fn()
  var onDismiss = vi.fn()
  var harness = setup(<ChannelsFirstRun enabledChannels={enabledChannels} defaultChannel={defaultChannel} onSave={onSave} onDismiss={onDismiss} />)

  return { ...harness, onSave, onDismiss }
}

function channelCard(channel: ReleaseChannel) {
  return within(screen.getByText(en(`chan.${channel}`)).closest('li') as HTMLElement)
}

function channelCardElement(channel: ReleaseChannel) {
  return screen.getByText(en(`chan.${channel}`)).closest('li') as HTMLElement
}

describe('the channels first-run screen', () => {
  it.each(CHANNEL_ORDER)('shows the %s row with its name, cadence, description, default choice and switch', (channel) => {
    var card: ReturnType<typeof within>
    renderFirstRun(EVERY_CHANNEL, 'stable')
    card = channelCard(channel)
    expect(card.getByText(en(`chan.${channel}.cadence`))).toBeInTheDocument()
    expect(card.getByText(en(`chan.${channel}.desc`))).toBeInTheDocument()
    expect(card.getByRole('radio')).toBeInTheDocument()
    expect(card.getByRole('switch', { name: en('chan.firstrun.toggle', { channel: en(`chan.${channel}`) }) })).toBeChecked()
  })

  it('lists the channels from the most to the least stable', () => {
    var names: (string | null | undefined)[]
    renderFirstRun(EVERY_CHANNEL, 'stable')
    names = within(screen.getByRole('radiogroup', { name: en('chan.firstrun.default_label') })).getAllByRole('listitem').map((row) => row.querySelector('.chan-name')?.textContent)
    expect(names).toEqual(CHANNEL_ORDER.map((channel) => en(`chan.${channel}`)))
  })

  it('shows the eyebrow, title, body and the later hint', () => {
    renderFirstRun(EVERY_CHANNEL, 'stable')
    expect(screen.getByText(en('chan.firstrun.eyebrow'))).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: en('chan.firstrun.title') })).toBeInTheDocument()
    expect(screen.getByText(en('chan.firstrun.body'))).toBeInTheDocument()
    expect(screen.getByText(en('chan.firstrun.later'))).toBeInTheDocument()
  })

  it('marks the default row as primary and the others as enabled', () => {
    renderFirstRun(EVERY_CHANNEL, 'rc')
    expect(channelCardElement('rc')).toHaveClass('chan-card', 'enabled', 'primary')
    expect(channelCardElement('stable')).toHaveClass('enabled')
    expect(channelCardElement('stable')).not.toHaveClass('primary')
    expect(channelCard('rc').getByRole('radio')).toHaveAttribute('aria-checked', 'true')
    expect(channelCard('rc').getByRole('radio')).toHaveClass('default-choice', 'active')
  })

  it('shows a switched-off channel as disabled, with its default choice unavailable', () => {
    renderFirstRun(['lts', 'stable', 'rc'], 'stable')
    expect(channelCardElement('testing')).toHaveClass('disabled')
    expect(channelCardElement('testing')).not.toHaveClass('enabled')
    expect(channelCard('testing').getByRole('radio')).toBeDisabled()
    expect(channelCard('testing').getByRole('radio')).toHaveAttribute('aria-checked', 'false')
  })

  it('moves the default choice to the row picked', async () => {
    var { user } = renderFirstRun(EVERY_CHANNEL, 'stable')
    await user.click(channelCard('lts').getByRole('radio'))
    expect(channelCard('lts').getByRole('radio')).toHaveAttribute('aria-checked', 'true')
    expect(channelCard('stable').getByRole('radio')).toHaveAttribute('aria-checked', 'false')
    expect(channelCardElement('lts')).toHaveClass('primary')
    expect(channelCardElement('stable')).not.toHaveClass('primary')
  })

  it('words the default choice as "is default" for the default and "make default" for the others', () => {
    renderFirstRun(EVERY_CHANNEL, 'stable')
    expect(channelCard('stable').getByText(en('chan.firstrun.is_default'))).toBeInTheDocument()
    expect(channelCard('rc').getByText(en('chan.firstrun.make_default'))).toBeInTheDocument()
  })

  it('reports the switches and the default choice on Save', async () => {
    var { user, onSave } = renderFirstRun(['lts', 'stable', 'rc'], 'stable')
    await user.click(channelCard('testing').getByRole('switch'))
    await user.click(channelCard('rc').getByRole('radio'))
    await user.click(screen.getByRole('button', { name: en('btn.save') }))
    expect(onSave).toHaveBeenCalledExactlyOnceWith(['lts', 'stable', 'rc', 'testing'], 'rc')
  })

  it('moves the default to the first channel still on when the default is switched off', async () => {
    var { user, onSave } = renderFirstRun(EVERY_CHANNEL, 'lts')
    await user.click(channelCard('lts').getByRole('switch'))
    expect(channelCardElement('lts')).not.toHaveClass('primary')
    expect(channelCardElement('stable')).toHaveClass('primary')
    await user.click(screen.getByRole('button', { name: en('btn.save') }))
    expect(onSave).toHaveBeenCalledExactlyOnceWith(['stable', 'rc', 'testing', 'experiment'], 'stable')
  })

  it('keeps Save off while every channel is off, with no default marked', () => {
    renderFirstRun([], 'stable')
    expect(screen.getByRole('button', { name: en('btn.save') })).toBeDisabled()
    expect(document.querySelector('.chan-card.primary')).toBeNull()
  })

  it('reports Not now without a choice', async () => {
    var { user, onSave, onDismiss } = renderFirstRun(EVERY_CHANNEL, 'stable')
    await user.click(screen.getByRole('button', { name: en('btn.not_now') }))
    expect(onDismiss).toHaveBeenCalledOnce()
    expect(onSave).not.toHaveBeenCalled()
  })
})
