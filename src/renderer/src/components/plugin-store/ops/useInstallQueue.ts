// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useRef, useEffect } from 'react'
import { enqueueInstall, cancelQueuedInstall, takeNextInstall, isInstallQueued, type AfterInstall, type InstallCall, type InstallQueue } from './queue'

export interface InstallQueueApi {
  isQueued: (pluginId: string) => boolean
  queueInstall: (call: InstallCall, afterInstall?: AfterInstall) => void
  cancelQueued: (pluginId: string) => void
}

interface InstallQueueOptions {
  printerId: string | undefined
  printActive: boolean
  // Starts one waiting install and says when it is over, so the next one can follow.
  startQueued: (call: InstallCall, afterInstall: AfterInstall | undefined, onSettled: () => void) => void
}

// The queue lives in a ref as well as in state: the chain that starts the next waiting install runs
// from an op's own callback, which must read the queue as it is now and not as it was at that render.
export function useInstallQueue({ printerId, printActive, startQueued }: InstallQueueOptions): InstallQueueApi {
  const [queue, setQueueState] = useState<InstallQueue>({})
  const queueRef = useRef<InstallQueue>({})
  const printActiveRef = useRef(printActive)
  const startQueuedRef = useRef(startQueued)
  const before = useRef({ printerId, active: printActive })
  useEffect(() => { printActiveRef.current = printActive; startQueuedRef.current = startQueued })

  function setQueue(next: InstallQueue) {
    queueRef.current = next
    setQueueState(next)
  }
  function startNext(forPrinterId: string) {
    if (printActiveRef.current) return
    const { entry, rest } = takeNextInstall(queueRef.current, forPrinterId)
    if (!entry) return
    setQueue(rest)
    startQueuedRef.current(entry.call, entry.afterInstall, () => startNext(forPrinterId))
  }
  // Only the end of a print seen on the same printer starts the queue: switching printers resets the
  // feed, and that must never read as "the print ended".
  useEffect(() => {
    const previous = before.current
    before.current = { printerId, active: printActive }
    if (printerId && previous.printerId === printerId && previous.active && !printActive) startNext(printerId)
  }, [printerId, printActive])

  return {
    isQueued: (pluginId) => isInstallQueued(queue, printerId, pluginId),
    queueInstall: (call, afterInstall) => setQueue(enqueueInstall(queueRef.current, { call, afterInstall })),
    cancelQueued: (pluginId) => { if (printerId) setQueue(cancelQueuedInstall(queueRef.current, printerId, pluginId)) },
  }
}
