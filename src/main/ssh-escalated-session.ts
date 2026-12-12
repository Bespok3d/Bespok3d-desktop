// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { Readable } from 'stream'

import type { Client } from 'ssh2'

import { NO_STDIN, withStdinFrom } from './ssh-escalation-scripts'
import type { RootCommandRunner } from './ssh-root'
import type { SshSession } from './ssh-session'
import { shellQuote } from './ssh-shell-quote'
import { withStdinFile } from './ssh-stdin-file'

interface RootShell {
  client: Client
  runAsRoot: RootCommandRunner
}

function rootExec(shell: RootShell, cmd: string): Promise<string> {
  return shell.runAsRoot(withStdinFrom(cmd, NO_STDIN))
}

function rootExecWithInput(shell: RootShell, cmd: string, input: Readable): Promise<string> {
  return withStdinFile(shell.client, input, (stdinPath) => shell.runAsRoot(withStdinFrom(cmd, stdinPath)))
}

// A strict login umask would carry over to root and leave the file unreadable to the printer's services.
async function rootWriteFile(shell: RootShell, remotePath: string, data: Buffer): Promise<void> {
  await rootExecWithInput(shell, `umask 022; cat > ${shellQuote(remotePath)}`, Readable.from([data]))
}

// SFTP would run as the login user, so a login that is not root moves files through root's own `cat`.
export function makeEscalatedSession(client: Client, host: string, runAsRoot: RootCommandRunner): SshSession {
  const shell: RootShell = { client, runAsRoot }

  return {
    host,
    exec: (cmd) => rootExec(shell, cmd),
    execWithInput: (cmd, input) => rootExecWithInput(shell, cmd, input),
    getContent: (remotePath) => rootExec(shell, `cat -- ${shellQuote(remotePath)}`),
    putContent: (remotePath, content) => rootWriteFile(shell, remotePath, Buffer.from(content)),
    putBytes: (remotePath, data) => rootWriteFile(shell, remotePath, data),
    close: () => client.end(),
  }
}
