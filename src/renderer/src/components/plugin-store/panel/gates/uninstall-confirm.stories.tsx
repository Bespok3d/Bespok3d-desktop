// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { UninstallConfirm } from './UninstallConfirm'
import '../../plugin-store.css'

export default { title: 'Store / Plugin detail / Uninstall confirm' }

function noop() {}

function savedAfterAMoment(): Promise<boolean> {
  return new Promise((resolve) => { setTimeout(() => resolve(true), 800) })
}

function notSaved(): Promise<boolean> {
  return Promise.reject(new Error('Spoolman keeps no data on this printer, so there is nothing to back up.'))
}

export function KeepsDataByDefault() {
  return <UninstallConfirm pluginTitle="Spoolman" dependents={[]} onUninstall={noop} onCancel={noop} />
}

export function WithBackup() {
  return <UninstallConfirm pluginTitle="Spoolman" dependents={[]} onBackupData={savedAfterAMoment} onUninstall={noop} onCancel={noop} />
}

export function BackupNotSaved() {
  return <UninstallConfirm pluginTitle="Spoolman" dependents={[]} onBackupData={notSaved} onUninstall={noop} onCancel={noop} />
}

export function WithDependents() {
  return <UninstallConfirm pluginTitle="RFID NTAG" dependents={['spoolman', 'filament-tracker']} onUninstall={noop} onCancel={noop} />
}
