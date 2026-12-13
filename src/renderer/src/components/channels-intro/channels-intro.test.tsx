// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { screen, waitFor, fireEvent, within } from '@testing-library/react'
import { setup } from '../../test/harness'
import { makeT } from '../../i18n'
import { Modal } from '../common/overlay/Modal'
import type { ReleaseChannel } from '../../data/types'
import { ChannelsIntro } from './ChannelsIntro'

const en = makeT('en')

const UNSEEN = {
  pgpEnabled: false, clientId: 'test-client', workbenchLayout: 'A' as const,
  appUpdateFrequency: 'launch' as const, appUpdateAutoDownload: false, appUpdateInstallOnQuit: false,
  primaryReleaseChannel: 'stable' as const, disabledChannels: ['testing', 'experiment'] as ReleaseChannel[],
  channelsIntroSeen: false,
}

interface IntroOptions {
  printerCount?: number
  usageQuestionSettled?: boolean
  stored?: Partial<typeof UNSEEN>
  modalInFront?: boolean
}

function noop() {}

function renderIntro(options: IntroOptions = {}) {
  var stored = { ...UNSEEN, ...options.stored }
  var set = vi.fn(async (patch: object) => ({ ...stored, ...patch }))
  var get = vi.fn().mockResolvedValue(stored)
  var intro = <ChannelsIntro printerCount={options.printerCount ?? 1} usageQuestionSettled={options.usageQuestionSettled ?? true} />
  var inFront = options.modalInFront ? <Modal onClose={noop}><p>Something else first</p></Modal> : null
  var harness = setup(<>{inFront}{intro}</>, { b3d: { settings: { get, set } } })

  return { ...harness, set, get }
}

// The same root shape renderIntro mounts, so a rerender updates the intro instead of mounting a new one.
function introWith(printerCount: number, usageQuestionSettled: boolean) {
  return <>{null}<ChannelsIntro printerCount={printerCount} usageQuestionSettled={usageQuestionSettled} /></>
}

function channelSwitch(channel: ReleaseChannel) {
  return screen.getByRole('switch', { name: en('chan.firstrun.toggle', { channel: en(`chan.${channel}`) }) })
}

function introTitle() {
  return screen.queryByText(en('chan.firstrun.title'))
}

// The settings are read before the intro decides, so "not shown" is only true once that read is done.
async function settingsRead(harness: ReturnType<typeof renderIntro>) {
  await waitFor(() => expect(harness.b3d.settings.get).toHaveBeenCalled())
  await new Promise((settle) => setTimeout(settle, 0))
}

describe('the channels introduction', () => {
  it('shows each channel switched as the settings have it, with what it means and how often it ships', async () => {
    renderIntro()
    expect(await screen.findByText(en('chan.firstrun.title'))).toBeInTheDocument()
    expect(channelSwitch('stable')).toBeChecked()
    expect(channelSwitch('testing')).not.toBeChecked()
    expect(screen.getByText(en('chan.lts.cadence'))).toBeInTheDocument()
    expect(screen.getByText(en('chan.experiment.desc'))).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: `${en('chan.stable')} ${en('chan.firstrun.is_default')}` })).toBeInTheDocument()
  })

  it('saves the switches, the default and that it was seen', async () => {
    var { user, set } = renderIntro()
    await user.click(await screen.findByRole('switch', { name: en('chan.firstrun.toggle', { channel: en('chan.testing') }) }))
    await user.click(channelSwitch('lts'))

    await user.click(screen.getByRole('button', { name: en('btn.save') }))
    expect(set).toHaveBeenCalledWith({ disabledChannels: ['lts', 'experiment'], primaryReleaseChannel: 'stable', channelsIntroSeen: true })
    expect(introTitle()).not.toBeInTheDocument()
  })

  it('moves the default to the first channel still on when the default is switched off', async () => {
    var { user, set } = renderIntro()
    await user.click(await screen.findByRole('switch', { name: en('chan.firstrun.toggle', { channel: en('chan.stable') }) }))

    await user.click(screen.getByRole('button', { name: en('btn.save') }))
    expect(set).toHaveBeenCalledWith(expect.objectContaining({ primaryReleaseChannel: 'lts' }))
  })

  it('lets the user pick another channel that is on as the default', async () => {
    var { user, set } = renderIntro()
    var rcCard: ReturnType<typeof within>
    await screen.findByText(en('chan.firstrun.title'))
    rcCard = within(screen.getByText(en('chan.rc')).closest('li') as HTMLElement)
    await user.click(rcCard.getByRole('radio', { name: `${en('chan.rc')} ${en('chan.firstrun.make_default')}` }))

    await user.click(screen.getByRole('button', { name: en('btn.save') }))
    expect(set).toHaveBeenCalledWith(expect.objectContaining({ primaryReleaseChannel: 'rc' }))
  })

  it('cannot save with every channel off', async () => {
    var { user } = renderIntro({ stored: { disabledChannels: ['lts', 'rc', 'testing', 'experiment'] } })
    await user.click(await screen.findByRole('switch', { name: en('chan.firstrun.toggle', { channel: en('chan.stable') }) }))
    expect(screen.getByRole('button', { name: en('btn.save') })).toBeDisabled()
  })

  it('writes only that it was seen on Not now', async () => {
    var { user, set } = renderIntro()
    await user.click(await screen.findByRole('button', { name: en('btn.not_now') }))
    expect(set).toHaveBeenCalledWith({ channelsIntroSeen: true })
    expect(introTitle()).not.toBeInTheDocument()
  })

  it('counts walking away as Not now', async () => {
    var { set } = renderIntro()
    fireEvent.keyDown(await screen.findByRole('dialog'), { key: 'Escape' })
    await waitFor(() => expect(set).toHaveBeenCalledWith({ channelsIntroSeen: true }))
  })

  it('is not shown again once seen', async () => {
    var harness = renderIntro({ stored: { channelsIntroSeen: true } })
    await settingsRead(harness)
    expect(introTitle()).not.toBeInTheDocument()
  })

  it('waits for the printer setup and the usage question', async () => {
    var harness = renderIntro({ printerCount: 0 })
    await settingsRead(harness)
    expect(introTitle()).not.toBeInTheDocument()

    harness.rerender(introWith(1, false))
    await new Promise((settle) => setTimeout(settle, 0))
    expect(introTitle()).not.toBeInTheDocument()

    harness.rerender(introWith(1, true))
    expect(await screen.findByText(en('chan.firstrun.title'))).toBeInTheDocument()
  })

  it('waits for another open modal to close', async () => {
    var harness = renderIntro({ modalInFront: true })
    await new Promise((settle) => setTimeout(settle, 0))
    expect(introTitle()).not.toBeInTheDocument()

    harness.rerender(introWith(1, true))
    expect(await screen.findByText(en('chan.firstrun.title'))).toBeInTheDocument()
  })

  it('shows the channels as they are when it appears, not as they were when the app opened', async () => {
    var harness = renderIntro({ printerCount: 0 })
    await settingsRead(harness)
    harness.get.mockResolvedValue({ ...UNSEEN, disabledChannels: ['experiment'] })

    harness.rerender(introWith(1, true))
    await screen.findByText(en('chan.firstrun.title'))
    expect(channelSwitch('testing')).toBeChecked()
  })
})
