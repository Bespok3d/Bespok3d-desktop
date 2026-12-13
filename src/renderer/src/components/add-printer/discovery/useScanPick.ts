// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect, useMemo } from 'react'
import { dedupeDevices } from '../../../data/printerDiscovery'
import type { NetworkDevice } from '../../../data/printerDiscovery'

// What the user picked: the row's id, plus the row as it was when clicked. A First Run pick starts
// with the id alone, since its row may not have been seen yet in this modal.
interface PickedRow {
  id: string
  asClicked?: NetworkDevice
}

function pickedRowOf(device: NetworkDevice | null): PickedRow | null {
  return device ? { id: device.id, asClicked: device } : null
}

// The picked device is read from the latest deduped list, so a later sighting (a new service, a model
// learned from another address) reaches it. Until its row is listed, the row as clicked stands in.
function currentDeviceOf(pickedRow: PickedRow | null, rows: NetworkDevice[]): NetworkDevice | null {
  if (!pickedRow) return null

  return rows.find((row) => row.id === pickedRow.id) ?? pickedRow.asClicked ?? null
}

export function useScanPick(initialPickedId: string | undefined, discovered: NetworkDevice[]) {
  const [scanning, setScanning] = useState(true)
  const [pickedRow, setPickedRow] = useState<PickedRow | null>(initialPickedId ? { id: initialPickedId } : null)
  const rows = useMemo(() => dedupeDevices(discovered), [discovered])

  function scheduleScanEnd() {
    const timer = setTimeout(() => setScanning(false), 1800)

    return () => clearTimeout(timer)
  }
  useEffect(scheduleScanEnd, [])

  return {
    scanning,
    picked: currentDeviceOf(pickedRow, rows),
    setPicked: (device: NetworkDevice | null) => setPickedRow(pickedRowOf(device)),
    onRescan: () => setScanning(true),
  }
}
