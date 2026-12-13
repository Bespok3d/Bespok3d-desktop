// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { InstallLogView } from './view'
import '../../plugin-store.css'

export default { title: 'Plugin store / Install log / View' }

const FINISHED: InstallLog = {
  pluginId: 'webcam-usb', timestamp: Date.UTC(2026, 11, 1, 10, 30), ok: true,
  phases: [{ id: 'upload', label: 'Upload', ok: true, items: [{ label: 'Copied files', ok: true, output: 'placed 4 files' }] }],
}

const STOPPED: InstallLog = {
  ...FINISHED, ok: false,
  phases: [
    FINISHED.phases[0],
    { id: 'apply', label: 'Apply', ok: false, items: [{ label: 'Restarted Klipper', ok: false, output: 'timed out after 30 s' }] },
  ],
}

export function Finished() {
  return <InstallLogView log={FINISHED} />
}

export function Stopped() {
  return <InstallLogView log={STOPPED} />
}
