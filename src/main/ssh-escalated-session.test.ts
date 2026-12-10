// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { Readable } from 'stream'

import { describe, expect, it, vi, type Mock } from 'vitest'

import { makeEscalatedSession } from './ssh-escalated-session'
import { STDIN_GUARD_COMMAND, STDIN_PATH_MARKER } from './ssh-escalation-scripts'
import type { RootCommandRunner } from './ssh-root'
import { FakeSshClient, type ExecCall } from './ssh-fake-client.test.helpers'

const GUARD_PATH = '/tmp/tmp.b3dguard'

function guardedPrinter({ command, channel }: ExecCall): void {
  if (command === STDIN_GUARD_COMMAND) channel.print(`${STDIN_PATH_MARKER}${GUARD_PATH}\n`)
  channel.exitAfterStdin(0)
}

function escalatedSession(): { client: FakeSshClient; runAsRoot: Mock<RootCommandRunner> } {
  const client = new FakeSshClient(guardedPrinter)
  const runAsRoot = vi.fn<RootCommandRunner>(async (script: string) => `root ran ${script}`)

  return { client, runAsRoot }
}

function uploadedText(client: FakeSshClient): string {
  return client.calls[1].channel.stdinText()
}

describe('escalated session', () => {
  it('runs a command as root with an empty stdin', async () => {
    const { client, runAsRoot } = escalatedSession()
    const session = makeEscalatedSession(client.asClient(), 'printer.local', runAsRoot)

    expect(await session.exec('ls /root')).toBe("root ran { ls /root\n} < '/dev/null'")
    expect(client.calls).toHaveLength(0)
  })

  it('feeds piped input to the root command through the guard file', async () => {
    const { client, runAsRoot } = escalatedSession()
    const session = makeEscalatedSession(client.asClient(), 'printer.local', runAsRoot)

    await session.execWithInput('tar -x', Readable.from(['archive']))
    expect(runAsRoot).toHaveBeenCalledWith(`{ tar -x\n} < '${GUARD_PATH}'`)
    expect(uploadedText(client)).toBe('archive')
  })

  it('reads a file with root cat', async () => {
    const { client, runAsRoot } = escalatedSession()
    const session = makeEscalatedSession(client.asClient(), 'printer.local', runAsRoot)

    expect(await session.getContent('/etc/my file')).toBe("root ran { cat -- '/etc/my file'\n} < '/dev/null'")
  })

  it('writes text and bytes with root cat, byte-exact', async () => {
    const { client, runAsRoot } = escalatedSession()
    const session = makeEscalatedSession(client.asClient(), 'printer.local', runAsRoot)
    const bytes = Buffer.from([0x00, 0xc3, 0xa9, 0xff])

    await session.putContent('/etc/a.cfg', 'café')
    expect(runAsRoot).toHaveBeenCalledWith(`{ umask 022; cat > '/etc/a.cfg'\n} < '${GUARD_PATH}'`)
    expect(uploadedText(client)).toBe('café')
    await session.putBytes('/etc/b.bin', bytes)
    expect(runAsRoot).toHaveBeenLastCalledWith(`{ umask 022; cat > '/etc/b.bin'\n} < '${GUARD_PATH}'`)
    expect(Buffer.concat(client.calls[3].channel.stdin).equals(bytes)).toBe(true)
  })

  it('closes the connection', () => {
    const { client, runAsRoot } = escalatedSession()

    makeEscalatedSession(client.asClient(), 'printer.local', runAsRoot).close()
    expect(client.ended).toBe(true)
  })
})
