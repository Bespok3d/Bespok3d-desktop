// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useRef, useEffect } from 'react'
import type { Plugin, Printer } from '../../data/types'
import type { ChannelPrefs } from '../common/hooks/useChannelPrefs'
import { useAsyncEffect } from '../common/hooks/useAsyncEffect'
import { nextAutoUpdate, autoUpdateJobKey } from './auto-update-queue'
import type { PrintStatus } from './auto-update-queue'
import { runAutoUpdate } from './run-auto-update'
import type { AutoUpdateOutcome } from './outcome'
import { useOpsInFlight } from '../plugin-store/ops/opsInFlight'

export interface AutoUpdateRunnerInputs {
  printers: Printer[]
  plugins: Plugin[]
  channelPrefs: ChannelPrefs
  savedVarsFor: (printer: Printer) => Record<string, string>
  printStates: Record<string, PrintStatus>
  // True while the app itself is installing or removing something: the runner waits for it to end. It
  // also waits for the installs and updates running from the store's cards and panels.
  appBusy: boolean
  onInstalled: (printerId: string) => void
}

// Updates, one at a time, every plugin the user set to update on its own, on each printer that is not
// printing. It looks again whenever the catalog, a printer's installed data, a print state or the app's
// own work changes, which covers a print ending. The opted-in list is read fresh each time, so a switch
// flipped in Settings counts at once. Returns what each update ended in, for the notification center.
export function useAutoUpdateRunner(inputs: AutoUpdateRunnerInputs): AutoUpdateOutcome[] {
  const { printers, plugins, channelPrefs, printStates } = inputs
  const storeOpsRunning = useOpsInFlight()
  const appBusy = inputs.appBusy || storeOpsRunning
  const [outcomes, setOutcomes] = useState<AutoUpdateOutcome[]>([])
  const [finishedCount, setFinishedCount] = useState(0)
  const running = useRef(false)
  const attemptedKeys = useRef(new Set<string>())
  const mounted = useRef(true)
  useEffect(() => () => { mounted.current = false }, [])
  useAsyncEffect(async (stale) => {
    if (appBusy || running.current) return
    const settings = await window.b3d.settings.get()
    if (stale() || running.current) return
    const job = nextAutoUpdate({
      printers, plugins, optedInIds: settings.autoUpdatePlugins ?? [],
      ceilingFor: channelPrefs.ceilingFor, disabledChannels: channelPrefs.disabledChannels,
      savedVarsFor: inputs.savedVarsFor, printStates, attemptedKeys: attemptedKeys.current,
    })
    if (!job) return
    running.current = true
    attemptedKeys.current.add(autoUpdateJobKey(job))
    const outcome = await runAutoUpdate(job)
    running.current = false
    if (outcome.ok) inputs.onInstalled(job.printerId)
    if (!mounted.current) return
    setOutcomes((previous) => [...previous, outcome])
    setFinishedCount((count) => count + 1)
  }, [printers, plugins, channelPrefs.primary, channelPrefs.prefs, channelPrefs.disabledChannels, printStates, appBusy, finishedCount])

  return outcomes
}
