// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Printer } from '../../data/types'
import { useCatalog } from '../../data/catalog'
import { pingAndUpdate, refreshEndpoints } from '../../data/printers'
import type { SetPrinters } from '../../data/printers/list'
import { printerKeyFor } from '../../data/plugin-vars'
import { useChannelPrefs } from '../common/hooks/useChannelPrefs'
import { usePrintStatuses } from './usePrintStatuses'
import { useAutoUpdateRunner } from './useAutoUpdateRunner'

interface AppAutoUpdateInputs {
  printers: Printer[]
  setPrinters: SetPrinters
  savedVarsOf: (printerKey: string) => Record<string, string>
  appBusy: boolean
}

// The runner wired to what the app holds: the catalog, the user's channel choices, each printer's saved
// plugin settings, and a refresh of the printer's installed data after an update.
export function useAppAutoUpdate({ printers, setPrinters, savedVarsOf, appBusy }: AppAutoUpdateInputs) {
  const { plugins } = useCatalog()
  const channelPrefs = useChannelPrefs()
  const { printStates, reportPrintState } = usePrintStatuses()
  function refreshInstalled(printerId: string) {
    const printer = printers.find((candidate) => candidate.id === printerId)
    if (printer) pingAndUpdate(printer, setPrinters)
    refreshEndpoints(printerId, setPrinters)
  }
  const autoUpdateOutcomes = useAutoUpdateRunner({
    printers, plugins, channelPrefs, printStates, appBusy,
    savedVarsFor: (printer) => savedVarsOf(printerKeyFor(printer)), onInstalled: refreshInstalled,
  })

  return { autoUpdateOutcomes, reportPrintState }
}
