// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReleaseChannel } from '../../../data/types'

// The install a person asked for while the printer was printing: the exact call, so it runs later as
// if it had been started then.
export interface InstallCall {
  printerId: string
  pluginId: string
  vars?: Record<string, string>
  depIds?: string[]
  sourceUrl?: string
  channel?: ReleaseChannel
}

// Work the caller wants done after the install lands (the panel saves the settings it sent).
export type AfterInstall = (ids: string[], log?: InstallLog) => void

export interface QueuedInstall {
  call: InstallCall
  afterInstall?: AfterInstall
}

// Waiting installs by printer, oldest first. Held in memory only: a restart forgets them.
export type InstallQueue = Record<string, QueuedInstall[]>

export function queuedFor(queue: InstallQueue, printerId: string): QueuedInstall[] {
  return queue[printerId] ?? []
}

export function isInstallQueued(queue: InstallQueue, printerId: string | undefined, pluginId: string): boolean {
  if (!printerId) return false

  return queuedFor(queue, printerId).some((entry) => entry.call.pluginId === pluginId)
}

// A plugin waits once: choosing another version replaces the earlier choice.
export function enqueueInstall(queue: InstallQueue, entry: QueuedInstall): InstallQueue {
  const { printerId, pluginId } = entry.call
  const others = queuedFor(queue, printerId).filter((waiting) => waiting.call.pluginId !== pluginId)

  return { ...queue, [printerId]: [...others, entry] }
}

export function cancelQueuedInstall(queue: InstallQueue, printerId: string, pluginId: string): InstallQueue {
  return { ...queue, [printerId]: queuedFor(queue, printerId).filter((entry) => entry.call.pluginId !== pluginId) }
}

export function takeNextInstall(queue: InstallQueue, printerId: string): { entry: QueuedInstall | null; rest: InstallQueue } {
  const [entry, ...remaining] = queuedFor(queue, printerId)

  return { entry: entry ?? null, rest: { ...queue, [printerId]: remaining } }
}
