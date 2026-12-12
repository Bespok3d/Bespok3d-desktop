// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { shell } from 'electron'

const BESPOK3D_WEBSITE = 'https://bespok3d.app/'

// Where to get the app when the updater cannot run here.
export function openBespok3dWebsite(): Promise<void> {
  return shell.openExternal(BESPOK3D_WEBSITE)
}
