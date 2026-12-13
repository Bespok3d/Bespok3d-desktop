// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect } from 'react'
import type { Printer } from '../../data/types'
import { usePrintState } from '../plugin-store/usePrintState'
import type { PrintStatus } from './auto-update-queue'

// Until the printer's feed has spoken once, "no blocked actions" only means "not heard yet", and an
// update must not start on that.
function useFeedHeard(printer: Printer): boolean {
  const [heard, setHeard] = useState(false)
  function listenForFirstEvent() {
    setHeard(false)

    return window.b3d.printers.onPrintState((event) => {
      if (event.printerId === printer.id) setHeard(true)
    })
  }
  useEffect(listenForFirstEvent, [printer.id, printer.status])

  return heard
}

function statusOf(heard: boolean, printActive: boolean): PrintStatus | null {
  if (!heard) return null

  return printActive ? 'printing' : 'idle'
}

// Reports whether this printer is printing, for the update runner. It shows nothing.
export function PrintStateWatcher({ printer, onStatus }: { printer: Printer; onStatus: (printerId: string, status: PrintStatus | null) => void }) {
  const { printActive } = usePrintState(printer)
  const heard = useFeedHeard(printer)
  const status = statusOf(heard, printActive)
  function report() {
    onStatus(printer.id, status)

    return () => onStatus(printer.id, null)
  }
  useEffect(report, [printer.id, status])

  return null
}
