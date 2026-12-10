// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { PrinterLogin } from './printers/ssh-login'
import { SUDO_PROBE_COMMAND, suCommand, sudoCommand } from './ssh-escalation-scripts'
import { FakeSshClient, type ExecCall, type FakeChannel, type FakePrinter } from './ssh-fake-client.test.helpers'
import { SU_SECOND_PROMPT_QUIET_MS, checkEscalationSecrets, rootCommandRunner } from './ssh-root'

const LOGIN_PASSWORD = 'pi-secret'
const ROOT_PASSWORD = 'r00t-secret'
const SUDO_LOGIN: PrinterLogin = {
  user: 'pi', password: LOGIN_PASSWORD, port: 22, access: { loginKind: 'password', escalation: 'sudo' },
}
const SU_LOGIN: PrinterLogin = {
  user: 'pi', password: LOGIN_PASSWORD, port: 22, rootPassword: ROOT_PASSWORD,
  access: { loginKind: 'password', escalation: 'su' },
}
const MARKER_PATTERN = /B3D-[0-9a-f]{32}/

afterEach(() => {
  vi.useRealTimers()
})

function sudoPrinter(probeExitCode: number): FakePrinter {
  return function sudoHost({ command, channel }: ExecCall) {
    if (command === SUDO_PROBE_COMMAND) {
      channel.exitAfterStdin(probeExitCode)

      return
    }
    channel.print('as root\n')
    channel.exitAfterStdin(0)
  }
}

function commandCall(client: FakeSshClient): ExecCall {
  return client.calls[client.calls.length - 1]
}

describe('sudo', () => {
  it('writes no password when sudo needs none, ends stdin and probes once per session', async () => {
    const client = new FakeSshClient(sudoPrinter(0))
    const runAsRoot = rootCommandRunner(client.asClient(), SUDO_LOGIN)

    await runAsRoot('id -u')
    expect(await runAsRoot('id -u')).toBe('as root\n')
    expect(client.calls.filter((call) => call.command === SUDO_PROBE_COMMAND)).toHaveLength(1)
    expect(commandCall(client).command).toBe(sudoCommand('id -u', true))
    expect(commandCall(client).channel.stdin).toHaveLength(0)
    expect(commandCall(client).channel.stdinEnded).toBe(true)
  })

  it('writes the password once, then ends stdin', async () => {
    const client = new FakeSshClient(sudoPrinter(1))

    expect(await rootCommandRunner(client.asClient(), SUDO_LOGIN)('id -u')).toBe('as root\n')
    expect(commandCall(client).command).toBe(sudoCommand('id -u', false))
    expect(commandCall(client).channel.stdin.map(String)).toEqual([`${LOGIN_PASSWORD}\n`])
    expect(commandCall(client).channel.stdinEnded).toBe(true)
  })

  it('fails before running anything when sudo asks for a password and there is none', async () => {
    const client = new FakeSshClient(sudoPrinter(1))
    const runAsRoot = rootCommandRunner(client.asClient(), { ...SUDO_LOGIN, password: '' })

    await expect(runAsRoot('id -u')).rejects.toThrow('sudo asks for a password')
    expect(client.calls.map((call) => call.command)).toEqual([SUDO_PROBE_COMMAND])
  })

  it('reports a wrong password with sudo own words and no secret', async () => {
    const client = new FakeSshClient(function wrongPassword({ command, channel }: ExecCall) {
      if (command !== SUDO_PROBE_COMMAND) channel.printError(`Sorry, try again.\nsudo: bad password ${LOGIN_PASSWORD}\n`)
      channel.exitAfterStdin(1)
    })
    const failure = rootCommandRunner(client.asClient(), SUDO_LOGIN)('id -u')

    await expect(failure).rejects.toThrow(/^Sorry, try again\.\nsudo: bad password \*\*\*$/)
  })
})

describe('sudo probe', () => {
  it('probes again after a probe that could not run', async () => {
    const client = new FakeSshClient(sudoPrinter(0))
    vi.spyOn(client, 'exec').mockImplementationOnce(function refuseChannel(_command, _options, callback) {
      callback(new Error('channel open failure'), undefined as never)
    })
    const runAsRoot = rootCommandRunner(client.asClient(), SUDO_LOGIN)

    await expect(runAsRoot('id -u')).rejects.toThrow('channel open failure')
    expect(await runAsRoot('id -u')).toBe('as root\n')
    expect(client.calls.map((call) => call.command)).toEqual([SUDO_PROBE_COMMAND, sudoCommand('id -u', true)])
  })

  it('probes again after a probe channel dropped with no exit code', async () => {
    const probeExitCodes = [undefined, 0]
    const client = new FakeSshClient(function dropFirstProbe({ command, channel }: ExecCall) {
      if (command === SUDO_PROBE_COMMAND) {
        channel.once('stdin-end', () => channel.exit(probeExitCodes.shift()))

        return
      }
      channel.print('as root\n')
      channel.exitAfterStdin(0)
    })
    const runAsRoot = rootCommandRunner(client.asClient(), { ...SUDO_LOGIN, password: '' })

    await expect(runAsRoot('id -u')).rejects.toThrow('The sudo check was cut off before it finished')
    expect(await runAsRoot('id -u')).toBe('as root\n')
  })
})

function markedBytes(marker: string, stdout: Buffer, stderr: string): Buffer {
  return Buffer.concat([Buffer.from(`${marker}\n`), stdout, Buffer.from(`\n${marker}\n${stderr}`)])
}

// One byte per chunk, so every multibyte character arrives split across chunks.
function printByteByByte(channel: FakeChannel, output: Buffer): void {
  Array.from(output).forEach((byte) => channel.print(Buffer.from([byte])))
}

function suPrinter(answer: (channel: FakeChannel, marker: string) => void): FakePrinter {
  return function promptForPassword({ command, channel }: ExecCall) {
    channel.print('Password: ')
    channel.once('stdin', () => answer(channel, MARKER_PATTERN.exec(command)?.[0] ?? 'no marker'))
  }
}

const SU_STDOUT = Buffer.from('café ✓\n')

function answerWithOutput(channel: FakeChannel, marker: string): void {
  printByteByByte(channel, markedBytes(marker, SU_STDOUT, ''))
  channel.exit(0)
}

describe('su', () => {
  it('answers the prompt once, on a quiet terminal, and returns stdout byte-exact', async () => {
    const client = new FakeSshClient(suPrinter(answerWithOutput))

    const stdout = await rootCommandRunner(client.asClient(), SU_LOGIN)('cat /etc/motd')
    const marker = MARKER_PATTERN.exec(client.calls[0].command)?.[0] ?? 'no marker'

    expect(stdout).toBe(SU_STDOUT.toString())
    expect(client.calls[0].command).toBe(suCommand(marker, 'cat /etc/motd'))
    expect(client.calls[0].options).toEqual({ pty: { modes: { ECHO: 0, OPOST: 0, ONLCR: 0 } } })
    expect(client.calls[0].channel.stdin.map(String)).toEqual([`${ROOT_PASSWORD}\n`])
    expect(client.calls[0].channel.stdinEnded).toBe(false)
  })

  it('waits for text ending in a colon before writing the password', async () => {
    const watch = { writesBeforePrompt: -1 }
    const client = new FakeSshClient(function bannerThenPrompt({ command, channel }: ExecCall) {
      channel.print('Welcome to the printer\n')
      setImmediate(() => { watch.writesBeforePrompt = channel.stdin.length })
      suPrinter(answerWithOutput)({ command, channel, options: {} })
    })

    await rootCommandRunner(client.asClient(), SU_LOGIN)('true')
    expect(watch.writesBeforePrompt).toBe(0)
    expect(client.calls[0].channel.stdin).toHaveLength(1)
  })

  it('takes a notice line ending in a colon for output, not for the prompt', async () => {
    const watch = { writesBeforePrompt: -1 }
    const client = new FakeSshClient(function noticeThenPrompt({ command, channel }: ExecCall) {
      channel.print('Notice:\n')
      setImmediate(() => { watch.writesBeforePrompt = channel.stdin.length })
      suPrinter(answerWithOutput)({ command, channel, options: {} })
    })

    await rootCommandRunner(client.asClient(), SU_LOGIN)('true')
    expect(watch.writesBeforePrompt).toBe(0)
    expect(client.calls[0].channel.stdin.map(String)).toEqual([`${ROOT_PASSWORD}\n`])
  })
})

describe('su second prompt', () => {
  it('closes the terminal at a second prompt that stays unanswered, without writing the password again', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const client = new FakeSshClient(suPrinter(function promptAgain(channel: FakeChannel) {
      channel.print('\nCurrent password: ')
    }))
    const failure = expect(rootCommandRunner(client.asClient(), SU_LOGIN)('true'))
      .rejects.toThrow(/^su - did not finish the command: Password: \nCurrent password:$/)

    await vi.waitFor(() => expect(vi.getTimerCount()).toBe(1))
    vi.advanceTimersByTime(SU_SECOND_PROMPT_QUIET_MS)
    await failure
    expect(client.calls[0].channel.stdin).toHaveLength(1)
    expect(client.calls[0].channel.closedByClient).toBe(true)
  })

  it('keeps going when text ending in a colon is followed by more output', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const client = new FakeSshClient(suPrinter(function noteThenOutput(channel: FakeChannel, marker: string) {
      channel.print('\nNote: ')
      answerWithOutput(channel, marker)
    }))

    expect(await rootCommandRunner(client.asClient(), SU_LOGIN)('true')).toBe(SU_STDOUT.toString())
    vi.advanceTimersByTime(SU_SECOND_PROMPT_QUIET_MS)
    expect(client.calls[0].channel.closedByClient).toBe(false)
  })
})

describe('su failures', () => {
  it('reports a wrong password with no secret in the message', async () => {
    const client = new FakeSshClient(suPrinter(function refuse(channel: FakeChannel) {
      channel.print(`\nsu: Authentication failure for ${ROOT_PASSWORD}\n`)
      channel.exit(1)
    }))

    await expect(rootCommandRunner(client.asClient(), SU_LOGIN)('true'))
      .rejects.toThrow(/^su - did not finish the command: Password: \nsu: Authentication failure for \*\*\*$/)
  })

  it('reports the command error from the fenced stderr', async () => {
    const client = new FakeSshClient(suPrinter(function commandFails(channel: FakeChannel, marker: string) {
      channel.print(markedBytes(marker, Buffer.alloc(0), 'cat: /nope: No such file or directory'))
      channel.exit(1)
    }))

    await expect(rootCommandRunner(client.asClient(), SU_LOGIN)('cat /nope'))
      .rejects.toThrow(/^cat: \/nope: No such file or directory$/)
  })
})

describe('checkEscalationSecrets', () => {
  it('needs a root password for su', () => {
    expect(() => checkEscalationSecrets({ ...SU_LOGIN, rootPassword: '' })).toThrow('su - needs the root password')
  })

  it('rejects a typed secret with a line break', () => {
    expect(() => checkEscalationSecrets({ ...SU_LOGIN, rootPassword: 'r00t\n' })).toThrow(/^The root password/)
    expect(() => checkEscalationSecrets({ ...SUDO_LOGIN, password: 'pi\r' })).toThrow(/^The login password/)
  })

  it('leaves a login with no escalation alone', () => {
    expect(() => checkEscalationSecrets({ user: 'root', password: 'a\nb', port: 22 })).not.toThrow()
  })
})
