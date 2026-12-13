// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useRef, useEffect } from 'react'
import { useGatedInstall } from '../../../hooks/installGate'
import { executeOp, IDLE_OP_SLOT, type LastCall, type OpHandlers, type OpSlot } from '../../../hooks/pluginOps'
import type { JustInstalled } from './useJustInstalled'
import type { AfterInstall, InstallCall } from './queue'
import { trackOp } from './opsInFlight'

export type OpDone = (ids: string[], pluginId: string, action: 'install' | 'uninstall', log?: InstallLog) => void

export interface RunningCall {
  call: LastCall
  afterInstall?: AfterInstall
}

export function installCallOf(call: InstallCall): LastCall {
  return { op: 'install', ...call }
}

export interface OpRunner {
  slots: Record<string, OpSlot>
  lastStartedId: string | null
  run: (running: RunningCall, onSettled?: () => void) => void
  startInstall: (call: InstallCall, afterInstall?: AfterInstall, onSettled?: () => void) => void
  retry: (pluginId: string) => void
}

// Runs the installs and removals of every plugin of the store and keeps one op slot for each of them.
export function useOpRunner(onDone: OpDone, justInstalled: JustInstalled): OpRunner {
  const gatedInstall = useGatedInstall()
  const [slots, setSlots] = useState<Record<string, OpSlot>>({})
  const [lastStartedId, setLastStartedId] = useState<string | null>(null)
  const lastCalls = useRef<Record<string, RunningCall>>({})
  const onDoneRef = useRef(onDone)
  useEffect(() => { onDoneRef.current = onDone })

  function patchSlot(pluginId: string, change: (slot: OpSlot) => Partial<OpSlot>) {
    setSlots((prev) => {
      const slot = prev[pluginId] ?? IDLE_OP_SLOT

      return { ...prev, [pluginId]: { ...slot, ...change(slot) } }
    })
  }
  function handlersFor(running: RunningCall, onSettled?: () => void): OpHandlers {
    return {
      patch: (change) => patchSlot(running.call.pluginId, change),
      onDone: (ids, pluginId, action, log) => {
        if (action === 'install') running.afterInstall?.(ids, log)
        if (action === 'install') justInstalled.mark(pluginId)
        onDoneRef.current(ids, pluginId, action, log)
      },
      onSettled,
    }
  }
  function run(running: RunningCall, onSettled?: () => void) {
    lastCalls.current[running.call.pluginId] = running
    setLastStartedId(running.call.pluginId)
    justInstalled.clear(running.call.pluginId)
    const endTracking = trackOp()
    executeOp(running.call, handlersFor(running, () => { endTracking(); onSettled?.() }))
  }
  function startInstall(call: InstallCall, afterInstall?: AfterInstall, onSettled?: () => void) {
    gatedInstall(() => run({ call: installCallOf(call), afterInstall }, onSettled), [call.sourceUrl])
  }
  function retry(pluginId: string) {
    const last = lastCalls.current[pluginId]
    if (last) run(last)
  }

  return { slots, lastStartedId, run, startInstall, retry }
}
