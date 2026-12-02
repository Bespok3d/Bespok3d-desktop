// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A stand-in SSH session for the escape harness: no network, every call is written down, so the
// harness can show which printer a client reached and that its session was closed.
import type { SshSession } from '../../ssh'

export interface RecordingSession {
  session: SshSession
  calls: string[]
  isClosed: () => boolean
}

const HARNESS_PRINTER_HOSTNAME = 'harness-printer'
// Every harness printer shows the same board, so a reconnect to the job's address passes the check.
const HARNESS_BOARD_SERIAL = 'HARNESS0001'
const BOARD_SERIAL_PATH = '/proc/device-tree/serial-number'

function commandOutput(command: string): string {
  if (command === 'hostname') return HARNESS_PRINTER_HOSTNAME
  if (command.includes(BOARD_SERIAL_PATH)) return HARNESS_BOARD_SERIAL

  return `ran ${command}`
}

export function recordingSession(host: string): RecordingSession {
  const calls: string[] = []
  const closed = { value: false }
  const session: SshSession = {
    host,
    exec: async (command) => {
      calls.push(`exec ${command}`)

      return commandOutput(command)
    },
    execWithInput: async (command) => {
      calls.push(`execWithInput ${command}`)

      return ''
    },
    getContent: async (remotePath) => {
      calls.push(`read ${remotePath}`)

      return `content of ${remotePath} on ${host}`
    },
    putContent: async (remotePath) => { calls.push(`write ${remotePath}`) },
    putBytes: async (remotePath) => { calls.push(`write ${remotePath}`) },
    close: () => { closed.value = true },
  }

  return { session, calls, isClosed: () => closed.value }
}
