// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import type { PrintStatus } from './auto-update-queue'

type PrintStates = Record<string, PrintStatus>

function withStatus(states: PrintStates, printerId: string, status: PrintStatus | null): PrintStates {
  const others = Object.entries(states).filter(([knownId]) => knownId !== printerId)

  return Object.fromEntries(status ? [...others, [printerId, status]] : others)
}

// Where the per-printer watchers leave what they heard. A printer that left or has not spoken yet has no entry.
export function usePrintStatuses(): { printStates: PrintStates; reportPrintState: (printerId: string, status: PrintStatus | null) => void } {
  const [printStates, setPrintStates] = useState<PrintStates>({})
  function reportPrintState(printerId: string, status: PrintStatus | null) {
    setPrintStates((current) => (current[printerId] === (status ?? undefined) ? current : withStatus(current, printerId, status)))
  }

  return { printStates, reportPrintState }
}
