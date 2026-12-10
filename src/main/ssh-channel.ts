// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Readable } from 'stream'

import type { Client, ClientChannel, ExecOptions } from 'ssh2'

// What one remote command left behind. `exitCode` is undefined when the channel closed without one,
// which is how a dropped connection ends a command.
export interface ChannelOutput {
  exitCode: number | undefined
  stdout: Buffer
  stderr: Buffer
}

export function openExecChannel(client: Client, cmd: string, options: ExecOptions = {}): Promise<ClientChannel> {
  return new Promise((resolve, reject) => {
    client.exec(cmd, options, (execError, stream) => execError ? reject(execError) : resolve(stream))
  })
}

// The chunks are kept as bytes and decoded once at the end: a character split across two chunks would
// come out garbled if each chunk were decoded on its own.
export function channelOutput(stream: ClientChannel): Promise<ChannelOutput> {
  return new Promise((resolve) => {
    const stdoutChunks: Buffer[] = []
    const stderrChunks: Buffer[] = []
    stream.on('data', (chunk: Buffer) => { stdoutChunks.push(chunk) })
    stream.stderr.on('data', (chunk: Buffer) => { stderrChunks.push(chunk) })
    stream.on('close', (exitCode?: number) => {
      resolve({ exitCode, stdout: Buffer.concat(stdoutChunks), stderr: Buffer.concat(stderrChunks) })
    })
  })
}

export function commandFailure(exitCode: number | undefined, stderrText: string): Error {
  return new Error(stderrText.trim() || `Command exited with code ${exitCode}`)
}

export async function commandResult(output: Promise<ChannelOutput>): Promise<string> {
  const { exitCode, stdout, stderr } = await output
  if (exitCode !== 0) throw commandFailure(exitCode, stderr.toString())

  return stdout.toString()
}

export async function runExec(client: Client, cmd: string): Promise<string> {
  return commandResult(channelOutput(await openExecChannel(client, cmd)))
}

// A failing input closes the channel, so the remote command sees a cut stream and fails rather than
// taking a truncated one for the whole.
export async function runExecWithInput(client: Client, cmd: string, input: Readable): Promise<string> {
  const stream = await openExecChannel(client, cmd)
  const output = commandResult(channelOutput(stream))
  const inputFailure = new Promise<never>((_, reject) => {
    input.on('error', (inputError) => {
      stream.destroy()
      reject(inputError)
    })
  })
  input.pipe(stream)

  return Promise.race([output, inputFailure])
}
