// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SdkMethod } from '@bespok3d/adapter-sdk'

const SECOND_MS = 1_000
const MINUTE_MS = 60 * SECOND_MS

// waitBack gives up on its own after five minutes; its call limit sits just above that, so the
// printer's own "did not reconnect" message is what the user sees.
export const SDK_CALL_LIMIT_MS: Readonly<Record<SdkMethod, number>> = {
  'printer.exec': 10 * MINUTE_MS,
  'printer.execWithInput': 10 * MINUTE_MS,
  'printer.read': 2 * MINUTE_MS,
  'printer.write': 2 * MINUTE_MS,
  'printer.waitBack': 5 * MINUTE_MS + 30 * SECOND_MS,
  'package.read': MINUTE_MS,
  'package.list': MINUTE_MS,
  'daemonPackage.read': MINUTE_MS,
  progress: 5 * SECOND_MS,
  log: 5 * SECOND_MS,
}

export const STEP_LIMIT_MS = 15 * MINUTE_MS
export const HANDSHAKE_LIMIT_MS = 30 * SECOND_MS
// Reading the printer's name or board serial is one short command. Kept small so a waitBack
// that connects at the last poll still finishes inside its call limit: 300 s + 3 s poll + 15 s
// SSH connect + this stays under 330 s.
export const IDENTITY_READ_LIMIT_MS = 10 * SECOND_MS

export function timeoutError(what: string, limitMs: number): Error {
  return new Error(`${what} timed out after ${Math.round(limitMs / SECOND_MS)} s`)
}

export function withTimeout<T>(work: Promise<T>, limitMs: number, what: string): Promise<T> {
  var timer: ReturnType<typeof setTimeout> | undefined
  const expiry = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(timeoutError(what, limitMs)), limitMs)
  })

  return Promise.race([work, expiry]).finally(() => clearTimeout(timer))
}
