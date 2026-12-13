// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { BlockNote } from './foot-notes'
import { QueueNote } from './queue-note'
import type { InstallBlock } from './install-gate'
import '../plugin-store.css'

export default { title: 'Store / Plugin detail / Foot notes' }

function noop() {}

const printRunning: InstallBlock = { reason: 'print_running', brief: 'A print is running', detail: 'The install waits for the print to finish so the printer is never interrupted.' }
const settingsMissing: InstallBlock = { reason: 'settings_missing', brief: 'A required setting is empty', detail: 'Fill in the required settings, then install.', action: 'configure' }

export function Printing() {
  return <BlockNote block={printRunning} onConfigure={noop} />
}

export function SettingsMissing() {
  return <BlockNote block={settingsMissing} onConfigure={noop} />
}

export function Queued() {
  return <QueueNote />
}
