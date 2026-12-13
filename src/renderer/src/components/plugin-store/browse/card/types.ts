// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Plugin, ReleaseChannel, TrustTier } from '../../../../data/types'
import type { UsePluginOpsResult } from '../../../../hooks/pluginOps'

// What a card shows about one plugin: the plugin and where it stands on the printer.
export interface CardState {
  plugin: Plugin
  installed: boolean
  deactivated?: boolean
  hasUpdate: boolean
  displayVersion: string
  displaySwVersion?: string
  installedVersion?: string
  displaySource?: string
  displayTrust?: TrustTier
  displayChannel: ReleaseChannel
  installedChannel?: ReleaseChannel
}

// The install running for this plugin: the same state the panel reads.
export type CardOps = Pick<UsePluginOpsResult, 'phase' | 'stepLabel'>
