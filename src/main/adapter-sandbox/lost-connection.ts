// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A dead sandbox ends the job the way a dropped SSH link does, so enrollment's connection-error
// check (message "Connection closed", code ECONNRESET) treats both alike.
export function lostConnectionError(cause?: unknown): Error {
  return Object.assign(new Error('Connection closed', { cause }), { code: 'ECONNRESET' })
}

// A refusal is not a lost connection: retrying cannot fix it, so it must not look like one.
export function sandboxRefusal(reason: string): Error {
  return new Error(`Adapter refused: ${reason}`)
}
