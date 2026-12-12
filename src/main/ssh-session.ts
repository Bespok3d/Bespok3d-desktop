// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Readable } from 'stream'

import type { PrinterLogin } from './printers/ssh-login'

export interface SshSession {
  host: string
  exec: (cmd: string) => Promise<string>
  // The same command with `input` piped to its stdin, ended when `input` ends: how many files travel to
  // the printer as one stream instead of one transfer each.
  execWithInput: (cmd: string, input: Readable) => Promise<string>
  getContent: (remotePath: string) => Promise<string>
  putContent: (remotePath: string, content: string) => Promise<void>
  putBytes: (remotePath: string, data: Buffer) => Promise<void>
  close: () => void
}

// No `access` means the root-password login every printer had before logins could be chosen.
export type SshConnectOptions = PrinterLogin & { host: string }
