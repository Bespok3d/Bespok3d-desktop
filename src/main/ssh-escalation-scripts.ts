// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { loginShellCommand, shellQuote } from './ssh-shell-quote'

// -k makes sudo ignore a cached login, so a recent sudo in another session cannot pass the check. It
// asks for `sh -c`, as every real command does, so a sudoers rule that allows only some commands
// answers the probe the same way it answers them.
export const SUDO_PROBE_COMMAND = loginShellCommand('sudo -n -k -- sh -c true')

export const NO_STDIN = '/dev/null'

// A login shell's startup files may print a banner first, maybe with no line break at its end, so the
// path comes on a line of its own.
export const STDIN_PATH_MARKER = 'B3D-STDIN:'

// Run as the login user. It makes a private temp file, prints its path, then holds the file until its
// own stdin ends. A dropped connection ends that stdin too, so the trap removes the file in every case.
export const STDIN_GUARD_SCRIPT =
  'umask 077; f=$(mktemp) || exit 1; trap \'rm -f -- "$f"\' EXIT; trap \'exit 1\' HUP INT TERM PIPE; ' +
  `printf '\\n${STDIN_PATH_MARKER}%s\\n' "$f"; cat >/dev/null`

export const STDIN_GUARD_COMMAND = loginShellCommand(STDIN_GUARD_SCRIPT)

const REDACTED = '***'

export type MarkedOutput =
  | { complete: true; stdout: Buffer; stderr: Buffer }
  | { complete: false; preamble: string }

// The escalated command never reads the channel's stdin: sudo takes the password from it, and su's
// stdin is the terminal that took the password.
export function withStdinFrom(body: string, stdinPath: string): string {
  return `{ ${body}\n} < ${shellQuote(stdinPath)}`
}

export function sudoCommand(script: string, passwordless: boolean): string {
  const sudoOptions = passwordless ? '-n' : "-S -k -p ''"

  return loginShellCommand(`sudo ${sudoOptions} -- sh -c ${shellQuote(script)}`)
}

// A terminal has one output stream, so the script keeps stderr apart and prints it after stdout, each
// part fenced by the marker. Anything su prints before the first marker (prompt, motd) is not output.
// The script ignores a hangup, so a dropped terminal does not kill it outright.
export function markedScript(marker: string, script: string): string {
  const quotedMarker = shellQuote(marker)

  return [
    "trap '' HUP",
    `printf '%s\\n' ${quotedMarker}`,
    `{ b3d_stderr=$( { ${script}`,
    '} 2>&1 >&3 3>&-); b3d_status=$?; } 3>&1',
    `printf '\\n%s\\n' ${quotedMarker}`,
    'printf \'%s\' "$b3d_stderr"',
    'exit "$b3d_status"',
  ].join('\n')
}

// BusyBox su on musl reads `su - -c CMD` as a login named -c; naming root works on every su. su hands
// the command to root's own login shell, so it is wrapped for that shell as well.
export function suCommand(marker: string, script: string): string {
  const rootShellCommand = loginShellCommand(markedScript(marker, script))

  return loginShellCommand(`LC_ALL=C su - root -c ${shellQuote(rootShellCommand)}`)
}

export function splitMarkedOutput(output: Buffer, marker: string): MarkedOutput {
  const opening = Buffer.from(`${marker}\n`)
  const closing = Buffer.from(`\n${marker}\n`)
  const openingIndex = output.indexOf(opening)
  if (openingIndex < 0) return { complete: false, preamble: output.toString() }
  const stdoutStart = openingIndex + opening.length
  const closingIndex = output.indexOf(closing, stdoutStart)
  if (closingIndex < 0) return { complete: false, preamble: output.subarray(0, openingIndex).toString() }

  return {
    complete: true,
    stdout: output.subarray(stdoutStart, closingIndex),
    stderr: output.subarray(closingIndex + closing.length),
  }
}

// PAM turns echo off and prints the prompt last, and pam_motd runs only after the password, so a
// colon closing the last line is the prompt. A line that ends in a colon and a line break is a notice.
export function asksForPassword(terminalText: string): boolean {
  return /:[ \t]*$/.test(terminalText)
}

export function redactSecrets(text: string, secrets: string[]): string {
  return secrets
    .filter((secret) => secret.length > 0)
    .reduce((redacted, secret) => redacted.replaceAll(secret, REDACTED), text)
}

// The secret is typed into the remote side followed by a newline: a line break inside it would end
// the password early and feed the rest to the shell as a command.
export function assertSingleLine(secret: string, secretName: string): void {
  if (/[\r\n]/.test(secret)) throw new Error(`The ${secretName} cannot contain a line break`)
}
