// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useRef } from 'react'
import { useGatedInstall } from './installGate'
import { useI18n } from '../i18n/context'
import { liveStepLine, liveStepText, type LiveStepLine } from '../utils/live-step'
import type { TFunction } from '../i18n'
import type { ReleaseChannel } from '../data/types'
import type { LiveStep } from '../../../main/store/live-steps'

export type Phase = 'idle' | 'working' | 'error'

export interface LastCall {
  op: 'install' | 'uninstall'
  printerId: string
  pluginId: string
  vars?: Record<string, string>
  depIds?: string[]
  cascade?: boolean
  eraseData?: boolean
  sourceUrl?: string
  channel?: ReleaseChannel
}

export interface UsePluginOpsResult {
  phase: Phase; errorKind: LastCall['op']; stepLabel: string; steps: LiveStepLine[]; errorMsg: string; log: InstallLog | null
  install: (printerId: string, pluginId: string, vars?: Record<string, string>, depIds?: string[], sourceUrl?: string, channel?: ReleaseChannel) => void
  uninstall: (printerId: string, pluginId: string, cascade?: boolean, eraseData?: boolean) => void
  retry: () => void
}

// Whether the device's live installed set proves the op already took effect: an uninstall is done when
// the plugin is gone, an install when it is present.
export function isOpCompleted(op: LastCall['op'], installedIds: string[], pluginId: string): boolean {
  const stillInstalled = installedIds.includes(pluginId)

  return op === 'uninstall' ? !stillInstalled : stillInstalled
}

// After an op request rejects, ask the device what is actually installed now: a network wobble can drop
// the response AFTER the daemon already finished the op, and telling the user "nothing changed" then is a
// lie (the camera really was removed). Returns the live installed ids when the end state already matches
// the op (so it succeeded despite the dropped reply), else null so the genuine error is shown.
async function verifyOpCompleted(call: LastCall): Promise<string[] | null> {
  try {
    const caps = await window.b3d.store.capabilities(call.printerId)
    const installedIds = Object.keys(caps.installed)

    return isOpCompleted(call.op, installedIds, call.pluginId) ? installedIds : null
  } catch {
    return null
  }
}

// Everything one plugin's op shows while it runs: the same shape the panel, the card and the queue read.
export interface OpSlot {
  phase: Phase
  errorKind: LastCall['op']
  currentStep: LiveStep | null
  steps: LiveStep[]
  errorMsg: string
  log: InstallLog | null
}

export const IDLE_OP_SLOT: OpSlot = { phase: 'idle', errorKind: 'install', currentStep: null, steps: [], errorMsg: '', log: null }

// The reactive surface a running op drives: one patch function over the op's slot, so the op machinery
// can live outside any hook and one slot per plugin can sit in a store-level registry.
export interface OpHandlers {
  patch: (change: (slot: OpSlot) => Partial<OpSlot>) => void
  onDone: (ids: string[], pluginId: string, action: LastCall['op'], log?: InstallLog) => void
  // Called once when the op ends either way, so a caller that chains ops can start the next one.
  onSettled?: () => void
}

function subscribeOpProgress(call: LastCall, handlers: OpHandlers): () => void {
  return window.b3d.store.onPluginProgress((progressEvent) => {
    if (progressEvent.printerId !== call.printerId || progressEvent.pluginId !== call.pluginId) return
    handlers.patch((slot) => ({ currentStep: progressEvent.step, steps: [...slot.steps, progressEvent.step] }))
  })
}

async function handleOpFailure(call: LastCall, err: Error, handlers: OpHandlers): Promise<void> {
  const verifiedIds = await verifyOpCompleted(call)
  if (verifiedIds) {
    handlers.patch(() => ({ phase: 'idle' }))
    handlers.onDone(verifiedIds, call.pluginId, call.op)
    handlers.onSettled?.()

    return
  }
  handlers.patch(() => ({ errorKind: call.op, phase: 'error', errorMsg: err.message }))
  handlers.onSettled?.()
}

export function executeOp(call: LastCall, handlers: OpHandlers): void {
  handlers.patch(() => ({ phase: 'working', currentStep: null, steps: [], errorMsg: '' }))
  const unsub = subscribeOpProgress(call, handlers)
  function onFail(err: Error) { unsub(); void handleOpFailure(call, err, handlers) }
  if (call.op === 'install') {
    window.b3d.store.install(call.printerId, call.pluginId, call.vars, call.depIds, call.sourceUrl, call.channel)
      .then(({ installedIds, log }) => { unsub(); handlers.patch(() => ({ log, phase: 'idle' })); handlers.onDone(installedIds, call.pluginId, 'install', log); handlers.onSettled?.() })
      .catch(onFail)

    return
  }
  window.b3d.store.uninstall(call.printerId, call.pluginId, call.cascade, call.eraseData)
    .then((ids) => { unsub(); handlers.patch(() => ({ phase: 'idle' })); handlers.onDone(ids, call.pluginId, 'uninstall'); handlers.onSettled?.() })
    .catch(onFail)
}

// The op's slot as the hook result the panel's zones read; worded on every render, so a language change
// rewords the steps already shown.
export function opsFromSlot(t: TFunction, slot: OpSlot): Pick<UsePluginOpsResult, 'phase' | 'errorKind' | 'errorMsg' | 'log' | 'stepLabel' | 'steps'> {
  return {
    phase: slot.phase, errorKind: slot.errorKind, errorMsg: slot.errorMsg, log: slot.log,
    stepLabel: slot.currentStep ? liveStepText(t, slot.currentStep) : '',
    steps: slot.steps.map((step) => liveStepLine(t, step)),
  }
}

export function usePluginOps(
  onDone: (ids: string[], pluginId: string, action: 'install' | 'uninstall', log?: InstallLog) => void,
): UsePluginOpsResult {
  const [slot, setSlot] = useState<OpSlot>(IDLE_OP_SLOT)
  const lastCall = useRef<LastCall | null>(null)
  const gatedInstall = useGatedInstall()
  const { t } = useI18n()
  const handlers: OpHandlers = { patch: (change) => setSlot((prev) => ({ ...prev, ...change(prev) })), onDone }
  function runOp(call: LastCall) { lastCall.current = call; executeOp(call, handlers) }

  return {
    ...opsFromSlot(t, slot),
    // Every single-plugin install goes through the install gate here, at the one seam it has, so no
    // caller can start one without the listing being offered first. A retry does not: it repeats a
    // call that already passed the gate.
    install: (printerId, pluginId, vars, depIds, sourceUrl, channel) =>
      gatedInstall(() => runOp({ op: 'install', printerId, pluginId, vars, depIds, sourceUrl, channel }), [sourceUrl]),
    uninstall: (printerId, pluginId, cascade, eraseData) => runOp({ op: 'uninstall', printerId, pluginId, cascade, eraseData }),
    retry: () => { if (lastCall.current) runOp(lastCall.current) },
  }
}
