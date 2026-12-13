// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { LocalRemoveIncomplete } from './LocalRemoveIncomplete'
import '../../plugin-store.css'

export default { title: 'Store / Plugin detail / Sideloaded removal not finished' }

function noop() {}

export function OnePrinterRefused() {
  const result = {
    removedFrom: [{ printerId: 'printer-small', nick: 'Junior', installedIds: [] }],
    failedOn: [{ printerId: 'printer-big', nick: 'Big U1', reason: 'The printer did not answer in time.' }],
    packageError: null,
  }

  return <LocalRemoveIncomplete pluginTitle="USB Camera" result={result} onRetry={noop} onClose={noop} />
}

export function CopyNotDeleted() {
  const result = {
    removedFrom: [{ printerId: 'printer-big', nick: 'Big U1', installedIds: [] }],
    failedOn: [],
    packageError: 'EACCES: permission denied',
  }

  return <LocalRemoveIncomplete pluginTitle="USB Camera" result={result} onRetry={noop} onClose={noop} />
}
