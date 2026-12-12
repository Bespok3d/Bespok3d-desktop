// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Bytes that every login shell (inside single quotes), sh (inside double quotes) and printf (in its
// format) all pass through unchanged. Every other byte travels as a printf octal escape.
const PORTABLE_LITERAL = /^[A-Za-z0-9 _.,:;=+@/(){}<>|&*?#~^[\]-]$/

// Single-quote a value for safe use inside a POSIX shell command (`exec` runs through a shell on the
// device). Use this for ANY path or value interpolated into an `exec` string that is not a fixed
// literal, so a stray quote, space, or `;` cannot break out of the command.
export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`
}

function printfFormatByte(byte: number): string {
  const character = String.fromCharCode(byte)
  if (PORTABLE_LITERAL.test(character)) return character

  return `\\${byte.toString(8).padStart(3, '0')}`
}

// sshd hands the command to the login user's shell, which may be csh (no line break allowed inside
// quotes) or fish (a backslash escapes inside single quotes). The command reaches sh as a printf
// format with no line break, no quote and no backslash pair, which every shell passes on untouched.
// A leading dash is escaped too, or printf would read the format as an option.
export function loginShellCommand(command: string): string {
  const printfFormat = Array.from(Buffer.from(command)).map(printfFormatByte).join('').replace(/^-/, '\\055')

  return `sh -c 'eval "$(printf "${printfFormat}")"'`
}
