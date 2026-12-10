// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { spawn, spawnSync, type ChildProcess } from 'child_process'
import { once } from 'events'
import { existsSync, rmSync, statSync } from 'fs'
import { Readable } from 'stream'
import { setTimeout as delay } from 'timers/promises'

import { describe, expect, it, onTestFinished, vi } from 'vitest'

import { STDIN_GUARD_COMMAND, STDIN_GUARD_SCRIPT, STDIN_PATH_MARKER } from './ssh-escalation-scripts'
import { FakeSshClient, type ExecCall } from './ssh-fake-client.test.helpers'
import { runShell } from './ssh-local-shell.test.helpers'
import { loginShellCommand } from './ssh-shell-quote'
import { withStdinFile } from './ssh-stdin-file'

const GUARD_PATH = '/tmp/tmp.b3dguard'
const RC_BANNER = 'Welcome: printer ready\n'
const MARKED_PATH_LINE = new RegExp(`^${STDIN_PATH_MARKER}(.*)\n`, 'm')
const PRIVATE_FILE_MODE = 0o600
const PERMISSION_BITS = 0o777
const CAT_POLL_MS = 10
const CAT_POLL_ATTEMPTS = 20
// pgrep took 10 to 20 ms when measured on a Mac; a stuck one is stopped after a second.
const PGREP_LIMIT_MS = 1000
const PGREP_MATCHED = 0
const PGREP_NO_MATCH = 1
const NO_SUCH_PROCESS = 'ESRCH'
// Room for all twenty polls to run to their limit, so a guard that never starts cat is reported by the
// poll's own error, not by a timeout.
const HANGUP_TEST_LIMIT_MS = 30_000

interface GuardWatch {
  guardClosed: boolean
}

function printerWithUpload(watch: GuardWatch, uploadExitCode: number): (call: ExecCall) => void {
  return function answer({ command, channel }: ExecCall) {
    if (command === STDIN_GUARD_COMMAND) {
      channel.print(RC_BANNER)
      channel.print(`${STDIN_PATH_MARKER}/tmp/`)
      channel.print(`tmp.b3dguard\n`)
      channel.exitAfterStdin(0)
      channel.once('close', () => { watch.guardClosed = true })

      return
    }
    if (uploadExitCode !== 0) channel.printError('No space left on device')
    channel.exitAfterStdin(uploadExitCode)
  }
}

function guardChannel(client: FakeSshClient): ExecCall['channel'] {
  return client.calls[0].channel
}

describe('withStdinFile on a scripted printer', () => {
  it('uploads the input to the guard file and hands the path to the command', async () => {
    const watch = { guardClosed: false }
    const client = new FakeSshClient(printerWithUpload(watch, 0))
    const runWithFile = vi.fn(async (stdinPath: string) => `used ${stdinPath}`)

    const result = await withStdinFile(client.asClient(), Readable.from([Buffer.from('payload')]), runWithFile)

    expect(result).toBe(`used ${GUARD_PATH}`)
    expect(client.calls[1].command).toBe(loginShellCommand(`cat > '${GUARD_PATH}'`))
    expect(client.calls[1].channel.stdinText()).toBe('payload')
    expect(guardChannel(client).stdinEnded).toBe(true)
    expect(watch.guardClosed).toBe(true)
  })
})

describe('withStdinFile when a step fails', () => {
  it('ends the guard and waits for it when the command fails', async () => {
    const watch = { guardClosed: false }
    const client = new FakeSshClient(printerWithUpload(watch, 0))
    const failingCommand = vi.fn(async () => { throw new Error('command failed') })

    await expect(withStdinFile(client.asClient(), Readable.from(['payload']), failingCommand))
      .rejects.toThrow('command failed')
    expect(guardChannel(client).stdinEnded).toBe(true)
    expect(watch.guardClosed).toBe(true)
  })

  it('ends the guard and waits for it when the upload fails, without running the command', async () => {
    const watch = { guardClosed: false }
    const client = new FakeSshClient(printerWithUpload(watch, 1))
    const runWithFile = vi.fn(async () => 'never')

    await expect(withStdinFile(client.asClient(), Readable.from(['payload']), runWithFile))
      .rejects.toThrow('No space left on device')
    expect(runWithFile).not.toHaveBeenCalled()
    expect(guardChannel(client).stdinEnded).toBe(true)
    expect(watch.guardClosed).toBe(true)
  })

  it('fails with the guard error when the guard closes before giving a path', async () => {
    const client = new FakeSshClient(function guardFails({ channel }: ExecCall) {
      channel.printError('mktemp: cannot create temp file')
      channel.exit(1)
    })

    await expect(withStdinFile(client.asClient(), Readable.from(['payload']), vi.fn()))
      .rejects.toThrow('mktemp: cannot create temp file')
    expect(client.calls).toHaveLength(1)
  })

  it('fails when the guard ends having printed only a banner, with no marked path', async () => {
    const client = new FakeSshClient(function bannerOnly({ channel }: ExecCall) {
      channel.print(RC_BANNER)
      channel.exit(0)
    })

    await expect(withStdinFile(client.asClient(), Readable.from(['payload']), vi.fn()))
      .rejects.toThrow('The guard ended without naming its temp file')
    expect(client.calls).toHaveLength(1)
  })
})

// TERM, not KILL: the guard traps TERM, so its own EXIT trap removes the temp file even when the test
// never learned the file's path.
function stopGuard(guard: ChildProcess): void {
  if (guard.exitCode !== null || guard.signalCode !== null) return
  try {
    process.kill(-guard.pid!, 'SIGTERM')
  } catch (killError) {
    if ((killError as NodeJS.ErrnoException).code !== NO_SUCH_PROCESS) throw killError
  }
}

// The cleanups run after a failed or timed-out test too, so no guard process or temp file outlives it.
async function startGuard(): Promise<{ guard: ChildProcess; guardPath: string }> {
  const guard = spawn('sh', ['-c', STDIN_GUARD_SCRIPT], { detached: true })
  onTestFinished(() => stopGuard(guard))
  const [firstChunk] = await once(guard.stdout!, 'data')
  const markedPath = String(firstChunk).match(MARKED_PATH_LINE)
  if (!markedPath) throw new Error(`the guard printed no marked path: ${String(firstChunk)}`)
  const guardPath = markedPath[1]
  onTestFinished(() => rmSync(guardPath, { force: true }))

  return { guard, guardPath }
}

function catIsRunning(processGroup: number): boolean {
  const pgrepRun = spawnSync('pgrep', ['-g', String(processGroup), '-x', 'cat'], { timeout: PGREP_LIMIT_MS })
  if (pgrepRun.status === PGREP_MATCHED) return true
  if (pgrepRun.status === PGREP_NO_MATCH || (pgrepRun.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT') return false
  throw new Error(`pgrep failed: ${pgrepRun.error?.message ?? String(pgrepRun.stderr)}`, { cause: pgrepRun.error })
}

// A hangup that lands while sh is still forking cat waits for cat to end, so the signal goes in once cat runs.
async function waitForCat(processGroup: number, attemptsLeft: number): Promise<void> {
  if (attemptsLeft === 0) throw new Error('the guard never started cat')
  if (catIsRunning(processGroup)) return
  await delay(CAT_POLL_MS)

  return waitForCat(processGroup, attemptsLeft - 1)
}

describe('the guard script on a real shell', () => {
  it('prints the path behind the marker after an rc banner, and leaves no file behind', () => {
    const ran = runShell('sh', `printf '${RC_BANNER.trim()}\\n'; ${STDIN_GUARD_COMMAND}`)
    const guardPath = ran.stdout.toString().match(MARKED_PATH_LINE)?.[1] ?? ''

    expect(ran.status).toBe(0)
    expect(ran.stdout.toString().startsWith(RC_BANNER)).toBe(true)
    expect(guardPath).toMatch(/^\//)
    expect(existsSync(guardPath)).toBe(false)
  })

  it('puts the marked path on a line of its own after a banner with no line break', () => {
    const ran = runShell('sh', `printf 'Welcome '; ${STDIN_GUARD_COMMAND}`)

    expect(ran.stdout.toString()).toMatch(new RegExp(`^Welcome \n${STDIN_PATH_MARKER}/.+\n$`))
  })

  it('makes a file only its owner can read, and removes it when its stdin ends', async () => {
    const { guard, guardPath } = await startGuard()
    const guardFileMode = (statSync(guardPath, { throwIfNoEntry: false })?.mode ?? 0) & PERMISSION_BITS
    guard.stdin!.end()
    await once(guard, 'exit')

    expect(guardFileMode).toBe(PRIVATE_FILE_MODE)
    expect(existsSync(guardPath)).toBe(false)
  })

  it('removes the file on a hangup', async () => {
    const { guard, guardPath } = await startGuard()

    await waitForCat(guard.pid!, CAT_POLL_ATTEMPTS)
    process.kill(-guard.pid!, 'SIGHUP')
    await once(guard, 'exit')
    expect(existsSync(guardPath)).toBe(false)
  }, HANGUP_TEST_LIMIT_MS)
})
