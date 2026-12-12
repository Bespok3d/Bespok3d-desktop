// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AdapterRun } from '../adapters/adapter-run'
import { checkDaemon } from '../printers'
import { shellQuote } from '../ssh'
import type { SshSession } from '../ssh'

// Where the daemon writes its log is the printer's own fact, so the path comes from the adapter; the
// app reads it on its own session, because a tail of a file is not a step the adapter has to run.
const DAEMON_LOG_TAIL_LINES = 200

export function formatDaemonStartFailure(logTail: string): string {
  const trimmed = logTail.trim()
  const baseMessage = 'Daemon did not start within the expected time'
  if (!trimmed) return baseMessage

  return `${baseMessage}\n\n--- daemon.log (last ${DAEMON_LOG_TAIL_LINES} lines) ---\n${trimmed}`
}

export function daemonLogTail(session: SshSession, daemonLog: string): Promise<string> {
  return session.exec(`tail -${DAEMON_LOG_TAIL_LINES} ${shellQuote(daemonLog)} 2>/dev/null || true`)
}

function runDaemonLogTail(run: AdapterRun): Promise<string> {
  return run.withAppSession((session) => daemonLogTail(session, run.adapter.metadata.daemonLog))
}

// Poll until the daemon answers on port 4269; on the final miss, surface the captured log tail so a
// start failure (import error, cert issue, bind failure) shows in the op modal instead of a bare timeout.
export async function waitForDaemon(ip: string, fetchLogTail?: () => Promise<string>, attemptsLeft = 10): Promise<void> {
  const isUp = await checkDaemon(ip)
  if (isUp) return
  if (attemptsLeft <= 1) {
    const logTail = fetchLogTail ? await fetchLogTail().catch(() => '') : ''
    throw new Error(formatDaemonStartFailure(logTail))
  }
  await new Promise<void>((resolve) => setTimeout(resolve, 2000))

  return waitForDaemon(ip, fetchLogTail, attemptsLeft - 1)
}

// The daemon at the address the run last reached the printer on, with the run's adapter naming the log.
export function waitForRunDaemon(run: AdapterRun): Promise<void> {
  return waitForDaemon(run.context.ip, () => runDaemonLogTail(run))
}
