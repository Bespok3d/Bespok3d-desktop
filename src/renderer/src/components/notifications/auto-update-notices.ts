// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { NotificationPrefs } from '../../../../main/settings'
import type { Plugin } from '../../data/types'
import type { AutoUpdateOutcome } from '../auto-update/outcome'
import type { Notice } from './notices'

function outcomeId(prefix: string, outcome: AutoUpdateOutcome): string {
  return `${prefix}:${outcome.printerId}:${outcome.pluginId}:${outcome.version}`
}

function noticeFor(outcome: AutoUpdateOutcome, name: string): Notice {
  const action = { kind: 'open-plugin' as const, pluginId: outcome.pluginId }
  if (outcome.ok) {
    return { id: outcomeId('auto-update-done', outcome), severity: 'info', titleKey: 'notif.auto_update.done.title', bodyKey: 'notif.auto_update.done.body', params: { name, version: outcome.version }, action: { ...action, labelKey: 'notif.auto_update.done.action' } }
  }

  return { id: outcomeId('auto-update-failed', outcome), severity: 'error', titleKey: 'notif.auto_update.failed.title', bodyKey: 'notif.auto_update.failed.body', params: { name, version: outcome.version, error: outcome.error ?? '' }, action: { ...action, labelKey: 'notif.auto_update.failed.action' } }
}

// A finished update is good news the user can switch off. A failed one never goes quiet: the plugin
// stays behind, and only a notice tells the user why.
export function autoUpdateNotices(outcomes: AutoUpdateOutcome[], plugins: Plugin[], prefs: NotificationPrefs): Notice[] {
  return outcomes
    .filter((outcome) => !outcome.ok || prefs.autoUpdateDone)
    .map((outcome) => noticeFor(outcome, plugins.find((plugin) => plugin.id === outcome.pluginId)?.title ?? outcome.pluginId))
}
