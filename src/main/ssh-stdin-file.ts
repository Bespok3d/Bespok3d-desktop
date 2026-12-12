// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Readable } from 'stream'

import type { Client, ClientChannel } from 'ssh2'

import { channelOutput, commandFailure, openExecChannel, runExecWithInput, type ChannelOutput } from './ssh-channel'
import { STDIN_GUARD_COMMAND, STDIN_PATH_MARKER } from './ssh-escalation-scripts'
import { loginShellCommand, shellQuote } from './ssh-shell-quote'

function markedPath(chunks: Buffer[]): string | null {
  const completeLines = Buffer.concat(chunks).toString().split('\n').slice(0, -1)
  const pathLine = completeLines.find((line) => line.startsWith(STDIN_PATH_MARKER))

  return pathLine === undefined ? null : pathLine.slice(STDIN_PATH_MARKER.length)
}

function guardFailure({ exitCode, stderr }: ChannelOutput): Error {
  if (exitCode === 0) return new Error('The guard ended without naming its temp file')

  return commandFailure(exitCode, stderr.toString())
}

// The guard prints its temp-file path behind the marker; closing before that means it failed.
function guardPath(guard: ClientChannel, closed: Promise<ChannelOutput>): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    guard.on('data', (chunk: Buffer) => {
      chunks.push(chunk)
      const path = markedPath(chunks)
      if (path !== null) resolve(path)
    })
    void closed.then((output) => reject(guardFailure(output)))
  })
}

// An escalated command cannot read the channel's stdin (sudo and su take the password from it), so the
// input goes to a private temp file first. The guard channel owns that file and removes it as soon as
// the guard's stdin ends: here, or when the connection drops.
export async function withStdinFile<Result>(
  client: Client,
  input: Readable,
  runWithFile: (stdinPath: string) => Promise<Result>
): Promise<Result> {
  const guard = await openExecChannel(client, STDIN_GUARD_COMMAND)
  const closed = channelOutput(guard)
  try {
    const stdinPath = await guardPath(guard, closed)
    await runExecWithInput(client, loginShellCommand(`cat > ${shellQuote(stdinPath)}`), input)

    return await runWithFile(stdinPath)
  } finally {
    guard.end()
    await closed
  }
}
