// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

import { describe, expect, it, onTestFinished } from 'vitest'

import {
  NO_STDIN,
  SUDO_PROBE_COMMAND,
  assertSingleLine,
  asksForPassword,
  markedScript,
  redactSecrets,
  splitMarkedOutput,
  sudoCommand,
  withStdinFrom,
} from './ssh-escalation-scripts'
import { runShell } from './ssh-local-shell.test.helpers'
import { loginShellCommand } from './ssh-shell-quote'

const MARKER = 'B3D-0123456789abcdef0123456789abcdef'

function markedOutput(...parts: (string | Buffer)[]): Buffer {
  return Buffer.concat(parts.map((part) => Buffer.from(part)))
}

describe('splitMarkedOutput', () => {
  it('drops the text before the first marker and splits stdout from stderr', () => {
    const output = markedOutput('Password: \n', `${MARKER}\n`, 'out\n', `\n${MARKER}\n`, 'err text')
    const marked = splitMarkedOutput(output, MARKER)

    expect(marked).toEqual({ complete: true, stdout: Buffer.from('out\n'), stderr: Buffer.from('err text') })
  })

  it('keeps stdout byte-exact: multibyte characters, CR LF and raw bytes', () => {
    const body = markedOutput('café ✓\r\n', Buffer.from([0x00, 0xff, 0x0a]))
    const marked = splitMarkedOutput(markedOutput(`${MARKER}\n`, body, `\n${MARKER}\n`), MARKER)

    expect(marked.complete && marked.stdout.equals(body)).toBe(true)
  })

  it('reads an empty stdout and an empty stderr', () => {
    const marked = splitMarkedOutput(markedOutput(`${MARKER}\n`, `\n${MARKER}\n`), MARKER)

    expect(marked).toEqual({ complete: true, stdout: Buffer.alloc(0), stderr: Buffer.alloc(0) })
  })

  it('reports the whole text when no marker came', () => {
    expect(splitMarkedOutput(Buffer.from('su: Authentication failure\n'), MARKER))
      .toEqual({ complete: false, preamble: 'su: Authentication failure\n' })
  })

  it('reports only the pre-marker text when the closing marker never came', () => {
    expect(splitMarkedOutput(markedOutput('motd\n', `${MARKER}\n`, 'half'), MARKER))
      .toEqual({ complete: false, preamble: 'motd\n' })
  })
})

describe('markedScript on a real shell', () => {
  it('keeps running the body when its own shell gets a hangup signal', () => {
    const ran = runShell('sh', markedScript(MARKER, 'kill -HUP $$; echo alive'))

    expect(ran.status).toBe(0)
    expect(splitMarkedOutput(ran.stdout, MARKER)).toEqual({ complete: true, stdout: Buffer.from('alive\n'), stderr: Buffer.alloc(0) })
  })
})

describe('escalated command lines', () => {
  it('checks for passwordless sudo the way real commands run, without trusting a cached login', () => {
    expect(SUDO_PROBE_COMMAND).toBe(loginShellCommand('sudo -n -k -- sh -c true'))
  })

  it('never prompts when sudo needs no password', () => {
    expect(sudoCommand('true', true)).toBe(loginShellCommand("sudo -n -- sh -c 'true'"))
  })

  it('reads the password from stdin, ignoring cached credentials and with no prompt text', () => {
    expect(sudoCommand('true', false)).toBe(loginShellCommand("sudo -S -k -p '' -- sh -c 'true'"))
  })
})

describe('withStdinFrom', () => {
  it('feeds the body from the file, not from the channel', () => {
    const stdinFolder = mkdtempSync(join(tmpdir(), 'b3d-stdin-'))
    onTestFinished(() => rmSync(stdinFolder, { recursive: true }))
    const stdinPath = join(stdinFolder, "in put's")
    writeFileSync(stdinPath, 'from the file')

    expect(runShell('sh', withStdinFrom('cat', stdinPath), 'from the channel').stdout.toString()).toBe('from the file')
  })

  it('gives an empty stdin when there is no input', () => {
    expect(runShell('sh', withStdinFrom('cat', NO_STDIN), 'from the channel').stdout.toString()).toBe('')
  })
})

describe('secret helpers', () => {
  it('redacts every copy of every non-empty secret', () => {
    expect(redactSecrets('pw and pw, root', ['pw', ''])).toBe('*** and ***, root')
  })

  it('rejects a secret with a line feed or a carriage return, without quoting it', () => {
    expect(() => assertSingleLine('se\ncret', 'root password')).toThrow(/^The root password cannot contain a line break$/)
    expect(() => assertSingleLine('se\rcret', 'root password')).toThrow(/^The root password cannot contain a line break$/)
    expect(() => assertSingleLine('secret', 'root password')).not.toThrow()
  })

  it('takes text ending in a colon as a password prompt', () => {
    expect(asksForPassword('Password: ')).toBe(true)
    expect(asksForPassword('Password:')).toBe(true)
    expect(asksForPassword('Last login: Mon\n')).toBe(false)
  })

  it('takes a line that ends in a colon and a line break for a notice, not a prompt', () => {
    expect(asksForPassword('Notice:\n')).toBe(false)
    expect(asksForPassword('Notice:\r\n')).toBe(false)
    expect(asksForPassword('Notice:\nPassword: \t')).toBe(true)
  })
})
