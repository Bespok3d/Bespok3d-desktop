// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { shellQuote } from '../ssh-shell-quote'

// A file the printer may not have reads as empty text rather than failing the probe that asked.
export function printerFileReadCommand(printerPath: string): string {
  return `cat ${shellQuote(printerPath)} 2>/dev/null; true`
}
