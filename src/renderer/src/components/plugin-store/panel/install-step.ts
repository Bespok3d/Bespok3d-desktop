// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Plugin } from '../../../data/types'
import type { DetailTab } from './tabs'

export type InstallStep = 'versions' | 'config' | 'install'

// Where an Install click takes the user. Each step shows once: the Versions picker when there is more
// than one to pick from, then the Config tab when there are settings the user has not seen, then the
// install itself. A tab the user already opened counts as shown, so no click sends them back to it.
export function installStep(plugin: Plugin, openedTabs: DetailTab[], hasUnseenSettings: boolean): InstallStep {
  if (plugin.sources.length > 1 && !openedTabs.includes('versions')) return 'versions'
  if (hasUnseenSettings && !openedTabs.includes('config')) return 'config'

  return 'install'
}
