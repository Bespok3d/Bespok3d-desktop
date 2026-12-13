// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useSyncExternalStore } from 'react'

// Installs and removals started from the store (cards and panels) are invisible to the app's own busy
// flag, so the store writes here and anything that must not overlap them, such as the auto-update
// runner, reads it. A module store because the store view can be unmounted while an op still runs.
const inFlight = { count: 0 }
const listeners = new Set<() => void>()

function announce() {
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)

  return () => { listeners.delete(listener) }
}

// Marks one op as running and returns the call that marks it ended, safe to call twice.
export function trackOp(): () => void {
  const ended = { done: false }
  inFlight.count += 1
  announce()

  return () => {
    if (ended.done) return
    ended.done = true
    inFlight.count -= 1
    announce()
  }
}

export function useOpsInFlight(): boolean {
  return useSyncExternalStore(subscribe, () => inFlight.count > 0)
}
