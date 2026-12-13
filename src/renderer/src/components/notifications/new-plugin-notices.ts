// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Plugin } from '../../data/types'
import type { Notice } from './notices'

export const NEW_PLUGIN_NOTICE_PREFIX = 'new-plugin:'

// A plugin id the store did not list the last time the user's seen set was taken. The seen set holds
// ids only, so a plugin that stays unseen keeps its notice until the user dismisses it.
export function newPluginNotices(plugins: Plugin[], seenIds: string[]): Notice[] {
  return plugins
    .filter((plugin) => !seenIds.includes(plugin.id))
    .map((plugin) => ({
      id: `${NEW_PLUGIN_NOTICE_PREFIX}${plugin.id}`,
      severity: 'info',
      titleKey: 'notif.new_plugin.title',
      bodyKey: 'notif.new_plugin.body',
      params: { name: plugin.title },
      newPlugin: { title: plugin.title, tagline: plugin.tagline, category: plugin.category, channel: plugin.channel, pluginId: plugin.id },
      action: { kind: 'open-plugin', pluginId: plugin.id, labelKey: 'notif.new_plugin.action' },
    }))
}

export function withPluginIds(seenIds: string[], plugins: Plugin[]): string[] {
  return [...new Set([...seenIds, ...plugins.map((plugin) => plugin.id)])]
}
