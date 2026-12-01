// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Whether removing Bespok3d from a printer can also take its settings and data. The daemon learned the
// choice in 0.16.0 and the jinni that carries it out in 0.3.0; a printer whose versions are not known
// yet is not offered it, because an older pair would remove Bespok3d and quietly leave the data.
import { isDaemonVersionAtLeast } from '@bespok3d/contract'

export const REMOVE_DATA_MIN_DAEMON = '0.16.0'
export const REMOVE_DATA_MIN_JINNI = '0.3.0'

export function printerCanRemoveData(printer: { daemonVersion?: string; jinniVersion?: string }): boolean {
  const { daemonVersion, jinniVersion } = printer
  if (daemonVersion === undefined || jinniVersion === undefined) return false

  return isDaemonVersionAtLeast(daemonVersion, REMOVE_DATA_MIN_DAEMON) && isDaemonVersionAtLeast(jinniVersion, REMOVE_DATA_MIN_JINNI)
}
