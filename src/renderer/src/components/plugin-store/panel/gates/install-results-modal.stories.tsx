// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { InstallResultsModal, type InstallResult } from './InstallResultsModal'
import '../../plugin-store.css'

export default { title: 'Store / Plugin detail / Install results' }

function noop() {}

const okResult: InstallResult = { pluginId: 'spoolman', title: 'Spoolman', category: 'filament', version: '1.2.0', channel: 'stable', ok: true }
const failedResult: InstallResult = { pluginId: 'camera', title: 'USB Camera', category: 'camera', version: '0.4.1', channel: 'testing', ok: false, message: 'The printer did not answer.' }

export function SingleOk() {
  return <InstallResultsModal results={[okResult]} onClose={noop} />
}

export function SingleFailed() {
  return <InstallResultsModal results={[failedResult]} onClose={noop} />
}

export function BatchMixed() {
  return <InstallResultsModal results={[okResult, failedResult]} onClose={noop} onOpen={noop} />
}
