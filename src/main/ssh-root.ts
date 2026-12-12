// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { randomBytes } from 'crypto'

import type { Client, ClientChannel, PseudoTtyOptions } from 'ssh2'

import type { PrinterLogin } from './printers/ssh-login'
import { channelOutput, commandFailure, openExecChannel, type ChannelOutput } from './ssh-channel'
import {
  SUDO_PROBE_COMMAND,
  assertSingleLine,
  asksForPassword,
  redactSecrets,
  splitMarkedOutput,
  suCommand,
  sudoCommand,
} from './ssh-escalation-scripts'

export type RootCommandRunner = (script: string) => Promise<string>

const MARKER_BYTES = 16

// A real prompt waits for an answer, so prompt-shaped text followed by this much silence is one.
export const SU_SECOND_PROMPT_QUIET_MS = 5000

// No echo, so the root password never comes back; no output processing, so stdout stays byte-exact.
const SU_TERMINAL: PseudoTtyOptions = { modes: { ECHO: 0, OPOST: 0, ONLCR: 0 } }

interface SudoShell {
  client: Client
  password: string
  passwordless: Promise<boolean> | null
}

interface SuPrompt {
  channel: ClientChannel
  marker: string
  rootPassword: string
  seen: Buffer[]
  answered: boolean
  done: boolean
  secondPromptTimer: NodeJS.Timeout | null
}

// Checked before connecting, so a bad secret never reaches the printer.
export function checkEscalationSecrets(login: PrinterLogin): void {
  const escalation = login.access?.escalation
  if (escalation === 'sudo') assertSingleLine(login.password, 'login password')
  if (escalation !== 'su') return
  if (!login.rootPassword) throw new Error('su - needs the root password')
  assertSingleLine(login.rootPassword, 'root password')
}

export function rootCommandRunner(client: Client, login: PrinterLogin): RootCommandRunner {
  if (login.access?.escalation === 'su') return (script) => runSu(client, login.rootPassword ?? '', script)
  const sudo: SudoShell = { client, password: login.password, passwordless: null }

  return (script) => runSudo(sudo, script)
}

async function probePasswordless(client: Client): Promise<boolean> {
  const channel = await openExecChannel(client, SUDO_PROBE_COMMAND)
  const output = channelOutput(channel)
  channel.end()
  const { exitCode } = await output
  if (exitCode === undefined) throw new Error('The sudo check was cut off before it finished')

  return exitCode === 0
}

// A probe that failed (a dropped channel, say) is not an answer, so the next command probes again.
function sudoPasswordless(sudo: SudoShell): Promise<boolean> {
  if (sudo.passwordless) return sudo.passwordless
  const probe = probePasswordless(sudo.client)
  sudo.passwordless = probe
  void probe.catch(() => { sudo.passwordless = null })

  return probe
}

async function runSudo(sudo: SudoShell, script: string): Promise<string> {
  const passwordless = await sudoPasswordless(sudo)
  if (!passwordless && !sudo.password) throw new Error('sudo asks for a password')
  const channel = await openExecChannel(sudo.client, sudoCommand(script, passwordless))
  const output = channelOutput(channel)
  channel.end(passwordless ? undefined : `${sudo.password}\n`)

  return sudoResult(await output, sudo.password)
}

function sudoResult(output: ChannelOutput, password: string): string {
  if (output.exitCode !== 0) throw commandFailure(output.exitCode, redactSecrets(output.stderr.toString(), [password]))

  return output.stdout.toString()
}

async function runSu(client: Client, rootPassword: string, script: string): Promise<string> {
  const marker = `B3D-${randomBytes(MARKER_BYTES).toString('hex')}`
  const channel = await openExecChannel(client, suCommand(marker, script), { pty: SU_TERMINAL })
  const output = channelOutput(channel)
  const prompt: SuPrompt = { channel, marker, rootPassword, seen: [], answered: false, done: false, secondPromptTimer: null }
  channel.on('data', (chunk: Buffer) => answerPasswordPrompt(prompt, chunk))

  return suResult(await output, marker, rootPassword)
}

// The terminal's stdin is never ended: only su reads it, and the channel closes when su exits.
// A second prompt (an expired root password, say) would wait forever for an answer that never comes,
// so it closes the channel and the command fails with what su printed.
function answerPasswordPrompt(prompt: SuPrompt, chunk: Buffer): void {
  if (prompt.done) return
  if (prompt.secondPromptTimer) clearTimeout(prompt.secondPromptTimer)
  prompt.seen.push(chunk)
  const terminalText = Buffer.concat(prompt.seen).toString()
  if (terminalText.includes(prompt.marker)) {
    prompt.done = true

    return
  }
  if (!asksForPassword(terminalText)) return
  if (prompt.answered) {
    prompt.secondPromptTimer = setTimeout(stopAtSecondPrompt, SU_SECOND_PROMPT_QUIET_MS, prompt).unref()

    return
  }
  prompt.answered = true
  prompt.seen = []
  prompt.channel.write(`${prompt.rootPassword}\n`)
}

function stopAtSecondPrompt(prompt: SuPrompt): void {
  prompt.done = true
  prompt.channel.close()
}

function suResult(output: ChannelOutput, marker: string, rootPassword: string): string {
  const marked = splitMarkedOutput(output.stdout, marker)
  if (!marked.complete) {
    const terminalText = redactSecrets(marked.preamble, [rootPassword]).trim()
    throw new Error(`su - did not finish the command: ${terminalText}`)
  }
  if (output.exitCode !== 0) throw commandFailure(output.exitCode, marked.stderr.toString())

  return marked.stdout.toString()
}
