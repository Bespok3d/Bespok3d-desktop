// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { spawnSync, type SpawnSyncReturns } from 'child_process'

// spawnSync blocks the test worker, so vitest's own 5 s timeout cannot stop a shell that hangs.
// This limit, under that timeout, turns a hang into a failed test. spawnSync cannot kill a process
// group, so whatever the shell started is left to end on its own.
const SHELL_RUN_LIMIT_MS = 4000
// A command may end without reading all the stdin it was given; that is not a failed run.
const UNREAD_STDIN_ERROR = 'EPIPE'

export function runShell(
  shellPath: string,
  commandLine: string,
  stdinText = '',
  shellEnv: NodeJS.ProcessEnv = process.env,
): SpawnSyncReturns<Buffer> {
  const ran = spawnSync(shellPath, ['-c', commandLine], {
    input: stdinText,
    env: shellEnv,
    timeout: SHELL_RUN_LIMIT_MS,
    killSignal: 'SIGKILL',
  })
  if (ran.error && (ran.error as NodeJS.ErrnoException).code !== UNREAD_STDIN_ERROR) {
    const stderrPart = ran.stderr?.length ? `; stderr: ${String(ran.stderr)}` : ''
    throw new Error(`Running ${shellPath} failed: ${ran.error.message}${stderrPart}`, { cause: ran.error })
  }

  return ran
}
