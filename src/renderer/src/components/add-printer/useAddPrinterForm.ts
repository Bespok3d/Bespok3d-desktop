// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect } from 'react'
import { matchedAdapterId } from '@bespok3d/contract/adapter-sdk'
import type { Printer } from '../../data/types'
import type { NetworkDevice } from '../../data/printerDiscovery'
import { buildPrinter } from '../../data/printers'
import { useScanPick } from './discovery/useScanPick'
import { NO_ADAPTER, isListedAdapter } from './adapterChoice'
import type { Tab } from './TabBar'

export interface AddPrinterForm {
  tab: Tab
  switchTab: (next: Tab) => void
  scanning: boolean
  picked: NetworkDevice | null
  setPicked: (device: NetworkDevice | null) => void
  onRescan: () => void
  manualIp: string
  setManualIp: (value: string) => void
  nick: string
  setNick: (value: string) => void
  adapterId: string
  setAdapterId: (value: string) => void
  customSshCredentials: boolean
  setCustomSshCredentials: (value: boolean) => void
  canAdd: boolean
  buildEntry: () => Printer
}

function canSubmit(tab: Tab, picked: NetworkDevice | null, manualIp: string, nick: string): boolean {
  if (nick.trim() === '') return false

  return tab === 'scan' ? picked !== null : manualIp.trim() !== ''
}

function firstAdapterId(adapters: AdapterInfo[]): string {
  return adapters[0]?.id ?? NO_ADAPTER
}

// Each adapter's own discovery rules say which devices are its kind, so a new printer kind needs no
// app release. A device no adapter recognizes gets none: the user picks one, since a wrong guess
// would run another printer's enrollment on it.
function pickedAdapterId(adapters: AdapterInfo[], picked: NetworkDevice): string {
  return matchedAdapterId(adapters, picked) ?? NO_ADAPTER
}

// Owns the whole "add a printer" form: the scan-vs-manual tab, the manual fields, and the
// device pick (via useScanPick). Picking a device pre-fills the adapter from its identity;
// switching tabs returns every field to its initial value so each tab starts a clean entry.
export function useAddPrinterForm(
  initialTab: Tab,
  initialPickedId: string | undefined,
  discovered: NetworkDevice[],
  adapters: AdapterInfo[],
): AddPrinterForm {
  const [tab, setTab] = useState<Tab>(initialTab)
  const [manualIp, setManualIp] = useState('')
  const [nick, setNick] = useState('')
  const [handChosenAdapterId, setHandChosenAdapterId] = useState<string | null>(null)
  const [customSshCredentials, setCustomSshCredentials] = useState(false)
  const { scanning, picked, setPicked, onRescan } = useScanPick(initialPickedId, discovered)
  // The adapter follows the picked device's match (or the first adapter when no device is picked, once
  // the list arrives over IPC) until the user chooses one by hand; a later sighting then never
  // overrides that choice.
  const adapterId = handChosenAdapterId ?? (picked ? pickedAdapterId(adapters, picked) : firstAdapterId(adapters))

  // A later sighting of the same device must not wipe what the user typed, so this runs on a new pick only.
  function startFreshOnNewPick() {
    if (!picked) return
    setNick('')
    setHandChosenAdapterId(null)
  }
  useEffect(startFreshOnNewPick, [picked?.id])

  function switchTab(next: Tab) {
    setTab(next)
    setPicked(null)
    setNick('')
    setManualIp('')
    setHandChosenAdapterId(null)
  }

  return {
    tab, switchTab, scanning, picked, setPicked, onRescan,
    manualIp, setManualIp, nick, setNick, adapterId, setAdapterId: setHandChosenAdapterId,
    customSshCredentials, setCustomSshCredentials,
    canAdd: isListedAdapter(adapters, adapterId) && canSubmit(tab, picked, manualIp, nick),
    buildEntry: () => buildPrinter(tab, picked, manualIp, nick, adapterId, customSshCredentials),
  }
}
