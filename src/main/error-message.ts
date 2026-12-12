// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A thrown value is `unknown`: an Error carries the human message on `.message`, while bare
// `String(error)` prints "Error: ..." for an Error and "[object Object]" for a plain object. The check lives
// here once, so a catch site that shows a failure shows the message, never the wrapper.
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
