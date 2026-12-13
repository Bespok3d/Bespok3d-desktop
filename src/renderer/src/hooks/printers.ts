// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect, useRef, type Dispatch, type SetStateAction } from 'react'
import type { Printer } from '../data/types'
import { toPrinter, reconcileDiscoveredAddress, pingAndUpdate, resetPrinterProbe, patchAndSave } from '../data/printers'
import { mergeDiscovered, networkDeviceOf } from '../data/printerDiscovery'
import type { NetworkDevice } from '../data/printerDiscovery'
import { useActiveWatch, removeRebootNoticesOf } from '../data/active-watch'
import { forgetAllKeptFor } from '../components/batch-ops/kept-over-a-quit'

interface SyncCtx {
  selectedId: string | null
  setSelectedId: Dispatch<SetStateAction<string | null>>
  setPrinters: Dispatch<SetStateAction<Printer[]>>
}

// What the app still owes the user about this printer goes with it: once the printer is gone,
// nothing would ever clear it.
function removePrinter(ctx: SyncCtx, id: string): void {
  window.b3d.printers.remove(id)
  resetPrinterProbe(id)
  forgetAllKeptFor(id)
  removeRebootNoticesOf(id)
  ctx.setPrinters((prev) => {
    const next = prev.filter((printer) => printer.id !== id)
    if (ctx.selectedId === id) ctx.setSelectedId(next[0]?.id ?? null)

    return next
  })
}

// At app start every printer is 'checking', and one probe is not a verdict: a daemon that is still
// coming up answers "not managed" and then answers "managed" a moment later. The confirming probe runs
// straight away rather than at the next poll, so the user waits a moment for the right banner instead
// of watching the app offer Recover and take the offer back.
const START_SETTLE_MS = 1200

export function usePrinterSync() {
  const [printers, setPrinters] = useState<Printer[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const printerListRef = useRef<Printer[]>([])
  const startSettleTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const ctx: SyncCtx = { selectedId, setSelectedId, setPrinters }

  function syncListRef() { printerListRef.current = printers }
  function startStatusPolling() {
    const pollInterval = setInterval(probeEveryPrinter, 15000)

    return () => clearInterval(pollInterval)
  }
  function probeEveryPrinter() {
    printerListRef.current.forEach((printer) => pingAndUpdate(printer, setPrinters))
  }
  function loadSavedPrinters() {
    window.b3d.printers.load().then((records) => {
      const loaded = records.map((rec) => toPrinter({ ...rec, status: 'checking' }))
      setPrinters(loaded)
      setSelectedId(loaded[0]?.id ?? null)
      loaded.forEach((printer) => pingAndUpdate(printer, setPrinters))
      startSettleTimer.current = setTimeout(probeEveryPrinter, START_SETTLE_MS)
    })

    return function cancelStartSettle() {
      if (startSettleTimer.current) clearTimeout(startSettleTimer.current)
    }
  }

  function handleRemovePrinter(id: string) { removePrinter(ctx, id) }
  function handleUpdatePrinterIcon(id: string, color?: string, image?: string, size?: number) {
    patchAndSave(setPrinters, id, { iconColor: color, iconImage: image, iconSize: size })
  }
  function handleSetCustomSshCredentials(id: string, value: boolean) {
    patchAndSave(setPrinters, id, { customSshCredentials: value })
  }

  useEffect(syncListRef, [printers])
  useEffect(startStatusPolling, [])
  useEffect(loadSavedPrinters, [])
  useActiveWatch(printers, setPrinters)

  return { printers, setPrinters, selectedId, setSelectedId, handleRemovePrinter, handleUpdatePrinterIcon, handleSetCustomSshCredentials }
}

export function useMdnsDiscovery(setPrinters: Dispatch<SetStateAction<Printer[]>>) {
  const [discovered, setDiscovered] = useState<NetworkDevice[]>([])

  function subscribeToMdns() {
    window.b3d.mdns.start()
    const unsub = window.b3d.mdns.onFound((found) => {
      if (!found.ip) return
      setDiscovered((prev) => {
        const existing = prev.find((device) => device.ip === found.ip)
        if (!existing) return [...prev, networkDeviceOf(found)]
        const merged = mergeDiscovered(existing, found)
        if (merged === existing) return prev

        return prev.map((device) => (device.ip === found.ip ? merged : device))
      })
      setPrinters((prev) =>
        prev.map((printer) => {
          const reconciled = reconcileDiscoveredAddress(printer, found)
          if (reconciled.ip !== printer.ip) window.b3d.printers.patch(printer.id, { ip: reconciled.ip, status: reconciled.status })

          return reconciled
        })
      )
    })

    return () => { window.b3d.mdns.stop(); unsub() }
  }
  useEffect(subscribeToMdns, [])

  return { discovered, setDiscovered }
}
