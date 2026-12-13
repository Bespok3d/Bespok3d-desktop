// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The daemon learned to erase and to back up one plugin's own data in 0.16.0. An older one takes the
// erase choice as a query field it does not know and keeps the data without a word, so the app refuses
// before asking. A daemon whose version is not known is not trusted with it either.
import { isDaemonVersionAtLeast, reportedVersionOrNull } from '@bespok3d/contract'

export const PLUGIN_DATA_MIN_DAEMON = '0.16.0'

const UPDATE_THE_DAEMON = "Update the daemon from the printer's page, then try again."

export const ERASE_NEEDS_NEWER_DAEMON =
  `Erasing a plugin's data needs daemon ${PLUGIN_DATA_MIN_DAEMON} or newer on this printer, so nothing was removed. ${UPDATE_THE_DAEMON}`

export const BACKUP_NEEDS_NEWER_DAEMON =
  `Backing up a plugin's data needs daemon ${PLUGIN_DATA_MIN_DAEMON} or newer on this printer, so nothing was saved. ${UPDATE_THE_DAEMON}`

export function daemonHandlesPluginData(daemonVersion: string | undefined): boolean {
  const running = reportedVersionOrNull(daemonVersion)

  return running !== null && isDaemonVersionAtLeast(running, PLUGIN_DATA_MIN_DAEMON)
}
