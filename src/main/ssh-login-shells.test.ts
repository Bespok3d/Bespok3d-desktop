// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// sshd runs every command line through the login user's shell, and su runs its command through root's.
// Each shell installed here plays both, with stand-ins for sudo and su that run what they were given
// as the test user.
import { type SpawnSyncReturns } from 'child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { basename, join } from 'path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  STDIN_GUARD_COMMAND,
  STDIN_PATH_MARKER,
  SUDO_PROBE_COMMAND,
  splitMarkedOutput,
  suCommand,
  sudoCommand,
} from './ssh-escalation-scripts'
import { runShell } from './ssh-local-shell.test.helpers'
import { loginShellCommand, shellQuote } from './ssh-shell-quote'

const MARKER = 'B3D-0123456789abcdef0123456789abcdef'
const SHELL_PATHS = [
  '/bin/sh', '/bin/dash', '/bin/bash', '/bin/ksh', '/bin/zsh', '/bin/csh', '/bin/tcsh',
  '/usr/bin/fish', '/usr/local/bin/fish', '/opt/homebrew/bin/fish',
]
const LOGIN_SHELLS = SHELL_PATHS.filter((shellPath) => existsSync(shellPath))
// Accepts only the options of the passwordless run, the probe and the password run, the empty prompt
// included, so a login shell that drops or splits an option fails here as it would with real sudo.
const SUDO_STAND_IN = '#!/bin/sh\nif [ "$1 $2" = \'-n --\' ]; then shift 2\n' +
  'elif [ "$1 $2 $3" = \'-n -k --\' ]; then shift 3\n' +
  'elif [ "$1 $2 $3 $5" = \'-S -k -p --\' ] && [ -z "$4" ]; then shift 5\nelse exit 7; fi\nexec "$@"\n'
const SU_STAND_IN = '#!/bin/sh\n[ "$1 $2 $3" = \'- root -c\' ] || exit 9\n[ "$LC_ALL" = C ] || exit 8\n' +
  'exec "$B3D_ROOT_SHELL" -c "$4"\n'
// A user's own startup files may refuse to overwrite a file.
const CSH_STARTUP = 'set noclobber\n'
const ZSH_STARTUP = 'setopt noclobber\n'
const ASCII_LAST_CODE = 0x7f
const EVERY_ASCII_CHARACTER = String.fromCharCode(...Array.from({ length: ASCII_LAST_CODE }, (_slot, index) => index + 1))
const STAND_IN_MODE = 0o755
const homeFolder = mkdtempSync(join(tmpdir(), 'b3d-login-shells-'))

beforeAll(() => {
  mkdirSync(join(homeFolder, 'bin'))
  writeFileSync(join(homeFolder, 'bin', 'sudo'), SUDO_STAND_IN)
  writeFileSync(join(homeFolder, 'bin', 'su'), SU_STAND_IN)
  chmodSync(join(homeFolder, 'bin', 'sudo'), STAND_IN_MODE)
  chmodSync(join(homeFolder, 'bin', 'su'), STAND_IN_MODE)
  writeFileSync(join(homeFolder, '.cshrc'), CSH_STARTUP)
  writeFileSync(join(homeFolder, '.zshenv'), ZSH_STARTUP)
})

afterAll(() => {
  rmSync(homeFolder, { recursive: true })
})

function runInLoginShell(loginShell: string, commandLine: string, stdinText = ''): SpawnSyncReturns<Buffer> {
  return runShell(loginShell, commandLine, stdinText, {
    HOME: homeFolder,
    ZDOTDIR: homeFolder,
    XDG_CONFIG_HOME: join(homeFolder, '.config'),
    PATH: `${join(homeFolder, 'bin')}:${process.env.PATH ?? ''}`,
    B3D_ROOT_SHELL: loginShell,
  })
}

describe.each(LOGIN_SHELLS)('sudo command lines under %s as the login shell', (loginShell) => {
  it('runs a sudo body of several lines with quotes, backslashes and percent signs', () => {
    const body = "printf '%s\\n' \"it's $((1 + 1))\" 'back\\slash'\nprintf '100%%!'"
    const ran = runInLoginShell(loginShell, sudoCommand(body, false))

    expect(ran.status).toBe(0)
    expect(ran.stdout.toString()).toBe("it's 2\nback\\slash\n100%!")
  })

  it('runs a passwordless sudo body', () => {
    const ran = runInLoginShell(loginShell, sudoCommand("printf '%s' \"it's\"", true))

    expect(ran.status).toBe(0)
    expect(ran.stdout.toString()).toBe("it's")
  })

  it('runs the sudo probe', () => {
    expect(runInLoginShell(loginShell, SUDO_PROBE_COMMAND).status).toBe(0)
  })
})

describe.each(LOGIN_SHELLS)('command lines under %s as the login and root shell', (loginShell) => {
  it('carries every character through to sh unchanged', () => {
    const text = `${EVERY_ASCII_CHARACTER}café ✓`
    const ran = runInLoginShell(loginShell, loginShellCommand(`printf '%s' ${shellQuote(text)}`))

    expect(ran.stdout.toString()).toBe(text)
  })

  it('runs su for root, under C locale messages, fencing stdout from stderr and keeping the exit status', () => {
    const body = "printf '%s\\n' \"it's\"\nprintf 'went wrong' >&2; exit 3"
    const ran = runInLoginShell(loginShell, suCommand(MARKER, body))

    expect(ran.status).toBe(3)
    expect(splitMarkedOutput(ran.stdout, MARKER))
      .toEqual({ complete: true, stdout: Buffer.from("it's\n"), stderr: Buffer.from('went wrong') })
  })

  it('runs the stdin guard, which names its file and removes it', () => {
    const ran = runInLoginShell(loginShell, STDIN_GUARD_COMMAND)
    const guardPath = ran.stdout.toString().split(STDIN_PATH_MARKER)[1]?.trim() ?? ''

    expect(ran.status).toBe(0)
    expect(guardPath).toMatch(/^\//)
    expect(existsSync(guardPath)).toBe(false)
  })

  it('fills the existing guard file even when the shell refuses to overwrite files', () => {
    const uploadPath = join(homeFolder, `upload-${basename(loginShell)}`)
    writeFileSync(uploadPath, '')
    const ran = runInLoginShell(loginShell, loginShellCommand(`cat > ${shellQuote(uploadPath)}`), 'payload')

    expect(ran.status).toBe(0)
    expect(readFileSync(uploadPath, 'utf8')).toBe('payload')
  })
})

describe('loginShellCommand', () => {
  it('escapes a leading dash, so printf never reads the command as an option', () => {
    expect(loginShellCommand('-n x')).toBe('sh -c \'eval "$(printf "\\055n x")"\'')
  })
})
