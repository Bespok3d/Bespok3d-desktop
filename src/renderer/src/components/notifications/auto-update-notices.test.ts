// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { autoUpdateNotices } from './auto-update-notices'
import type { NotificationPrefs } from '../../../../main/settings'
import { pluginAt } from '../auto-update/autoUpdateFixtures'

const PREFS: NotificationPrefs = { channelUpdates: true, newPlugins: true, updateAvailable: true, autoUpdateDone: true }
const DONE = { printerId: 'printer-1', pluginId: 'wled', version: '2.0.0', ok: true }
const FAILED = { printerId: 'printer-1', pluginId: 'wled', version: '2.0.0', ok: false, error: 'not enough space' }
const PLUGINS = [pluginAt('wled', '2.0.0')]

describe('autoUpdateNotices', () => {
  it('turns a finished update into an info notice that opens the plugin', () => {
    expect(autoUpdateNotices([DONE], PLUGINS, PREFS)).toEqual([{
      id: 'auto-update-done:printer-1:wled:2.0.0', severity: 'info',
      titleKey: 'notif.auto_update.done.title', bodyKey: 'notif.auto_update.done.body',
      params: { name: 'WLED', version: '2.0.0' },
      action: { kind: 'open-plugin', pluginId: 'wled', labelKey: 'notif.auto_update.done.action' },
    }])
  })

  it('turns a failed update into an error notice carrying the reason', () => {
    expect(autoUpdateNotices([FAILED], PLUGINS, PREFS)).toEqual([{
      id: 'auto-update-failed:printer-1:wled:2.0.0', severity: 'error',
      titleKey: 'notif.auto_update.failed.title', bodyKey: 'notif.auto_update.failed.body',
      params: { name: 'WLED', version: '2.0.0', error: 'not enough space' },
      action: { kind: 'open-plugin', pluginId: 'wled', labelKey: 'notif.auto_update.failed.action' },
    }])
  })

  it('hides the finished notice when the user switched it off, but never the failed one', () => {
    const quiet = { ...PREFS, autoUpdateDone: false }

    expect(autoUpdateNotices([DONE, FAILED], PLUGINS, quiet).map((notice) => notice.severity)).toEqual(['error'])
  })

  it('names the plugin by its id when the catalog does not have it', () => {
    expect(autoUpdateNotices([DONE], [], PREFS)[0].params).toEqual({ name: 'wled', version: '2.0.0' })
  })
})
