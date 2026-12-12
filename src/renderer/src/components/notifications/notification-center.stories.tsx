// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect } from 'react'
import { NotificationCenter } from './NotificationCenter'
import { addRebootNotice } from '../../data/active-watch/reboot-notices'
import { makeAdapterInfo } from '../../test/fixtures'

export default { title: 'App / Notification center' }

function ignoreChoice(): void {}

// Open the bell to read the notice of a printer that restarted itself because its screen was stuck.
export function PrinterRestartedItself() {
  addRebootNotice({ printerId: 'printer-1', printerName: 'Junior', noticeId: 'notice-1', rebootedAt: Date.now() - 20 * 60 * 1000 })

  return <NotificationCenter onOpenSettings={ignoreChoice} onOpenPlugin={ignoreChoice} installedVersions={{}} installedSources={{}} />
}

const ADAPTERS_WITH_OFFERS = [
  makeAdapterInfo({ id: 'snapmaker-u1', title: 'Snapmaker U1', version: '1.2.0', offer: { kind: 'update', version: '1.3.0' } }),
  makeAdapterInfo({ id: 'voron-24', title: 'Voron 2.4', version: '2.1.0', offer: { kind: 'rollback', version: '2.0.0', pulledReason: '2.1.0 could stop a print' } }),
  makeAdapterInfo({ id: 'klipper-generic', title: 'Klipper: generic', version: '1.0.0', offer: { kind: 'pulled', pulledReason: 'it is withdrawn while a fault is fixed' } }),
]

// The list is swapped while the story is open, so the other stories keep the adapters without offers.
function useAdaptersWithOffers(): void {
  const printers = window.b3d.printers
  const listed = printers.adaptersList
  printers.adaptersList = () => Promise.resolve(ADAPTERS_WITH_OFFERS)
  function restoreTheList() {
    return () => { printers.adaptersList = listed }
  }
  useEffect(restoreTheList, [])
}

// Open the bell to read an adapter update, a rollback with the reason and a pulled adapter.
export function AdapterUpdateRollbackAndPull() {
  useAdaptersWithOffers()

  return <NotificationCenter onOpenSettings={ignoreChoice} onOpenPlugin={ignoreChoice} installedVersions={{}} installedSources={{}} />
}
