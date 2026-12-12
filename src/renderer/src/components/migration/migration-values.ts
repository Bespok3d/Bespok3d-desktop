// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import type { Plugin } from '../../data/types'
import type { PendingUpdate } from '../batch-ops/pending-update'
import type { PluginMigration, UpdateAllPlan } from '../plugin-store/migrations'
import { useValuesCapture } from '../update-confirm/values-capture'

// The values step a change of shape goes through once the user starts it: a plugin taking over with a
// required setting nobody gave a value to is asked for it here, the way Update all asks, instead of the
// printer refusing it halfway through the change.
export function useMigrationValues(plugins: Plugin[], onMigrate: (printerId: string, migration: PluginMigration) => void) {
  const [pendingMove, setPendingMove] = useState<PendingUpdate | null>(null)
  const values = useValuesCapture(pendingMove, plugins, sendTheMove, endTheMove)

  function sendTheMove(plan: UpdateAllPlan) {
    const move = pendingMove
    setPendingMove(null)
    if (move) plan.migrations.forEach((migration) => onMigrate(move.printerId, migration))
  }

  function endTheMove() {
    setPendingMove(null)
  }

  function startTheMove(printerId: string, migration: PluginMigration) {
    const move: PendingUpdate = { printerId, plan: { updates: [], migrations: [migration] } }
    setPendingMove(move)
    values.confirmPicked(move, [])
  }

  return { capture: values.capture, startTheMove, confirmCaptured: values.confirmCaptured, cancelCapture: values.cancelCapture }
}
