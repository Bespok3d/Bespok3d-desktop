// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { setup } from '../../../test/harness'
import { makeT } from '../../../i18n'
import { NotificationsPane } from './NotificationsPane'
import { useNotificationPrefs } from '../../notifications/notification-prefs'

const en = makeT('en')
const KIND_KEYS = ['channelUpdates', 'newPlugins', 'updateAvailable', 'autoUpdateDone']

function storedSettings(notifications?: Record<string, boolean>) {
  return { settings: { get: vi.fn().mockResolvedValue({ notifications }) } }
}

async function switchFor(kind: string): Promise<HTMLElement> {
  var toggle = screen.getByRole('switch', { name: en(`settings.notifications.${kind}`) })
  await waitFor(() => expect(toggle).toBeEnabled())

  return toggle
}

function ShownChoice() {
  return <output data-testid="center">{String(useNotificationPrefs().updateAvailable)}</output>
}

describe('NotificationsPane', () => {
  it('shows the four kinds switched on when nothing is saved yet', async () => {
    var toggles: HTMLElement[]
    setup(<NotificationsPane />, { b3d: storedSettings() })

    toggles = await Promise.all(KIND_KEYS.map(switchFor))
    expect(toggles.map((toggle) => toggle.getAttribute('aria-checked'))).toEqual(['true', 'true', 'true', 'true'])
  })

  it('keeps the switches locked when the saved choices cannot be read, so the defaults never overwrite them', async () => {
    var get = vi.fn().mockRejectedValue(new Error('settings unreadable'))
    setup(<NotificationsPane />, { b3d: { settings: { get } } })

    await waitFor(() => expect(get).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.getByRole('switch', { name: en('settings.notifications.newPlugins') })).toBeDisabled()
  })

  it('shows the saved choices', async () => {
    setup(<NotificationsPane />, { b3d: storedSettings({ channelUpdates: true, newPlugins: false, updateAvailable: true, autoUpdateDone: false }) })

    expect(await switchFor('newPlugins')).toHaveAttribute('aria-checked', 'false')
    expect(await switchFor('channelUpdates')).toHaveAttribute('aria-checked', 'true')
  })

  it('switching one off saves the whole set with only that one changed', async () => {
    var { user, b3d } = setup(<NotificationsPane />, { b3d: storedSettings({ channelUpdates: true, newPlugins: false, updateAvailable: true, autoUpdateDone: true }) })

    await user.click(await switchFor('updateAvailable'))

    expect(b3d.settings.set).toHaveBeenCalledWith({ notifications: { channelUpdates: true, newPlugins: false, updateAvailable: false, autoUpdateDone: true } })
    expect(screen.getByRole('switch', { name: en('settings.notifications.updateAvailable') })).toHaveAttribute('aria-checked', 'false')
  })

  it('tells the notification center the new choices at once', async () => {
    var { user } = setup(<><NotificationsPane /><ShownChoice /></>, { b3d: storedSettings() })

    await waitFor(() => expect(screen.getByTestId('center')).toHaveTextContent('true'))
    await user.click(await switchFor('updateAvailable'))
    await waitFor(() => expect(screen.getByTestId('center')).toHaveTextContent('false'))
  })
})
