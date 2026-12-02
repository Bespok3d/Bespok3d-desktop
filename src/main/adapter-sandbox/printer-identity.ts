// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Who the job's printer is, read once when the job opens: its name, to find it again by mDNS after
// a reboot, and its board serial, to be sure a printer found on a new address is the same one. Every
// U1 answers to the same name, so the name alone would lead the job to any printer on the network.
import type { SshSession } from '../ssh'

import { IDENTITY_READ_LIMIT_MS, withTimeout } from './timeouts'

export interface PrinterIdentity {
  hostname: string | null
  boardSerial: string | null
}

// The SoC serial burned into the board; the device tree pads it with a NUL byte. Printers without
// it answer nothing, and the job then never follows the printer to a new address.
const BOARD_SERIAL_COMMAND = "tr -d '\\000' < /proc/device-tree/serial-number 2>/dev/null || true"
const HOSTNAME_PATTERN = /^[A-Za-z0-9-]{1,63}$/
const BOARD_SERIAL_PATTERN = /^[0-9A-Za-z]{4,64}$/

// The printer reports its own name; anything that is not a plain host label is not looked up.
export function parsePrinterHostname(commandOutput: string): string | null {
  const hostname = commandOutput.trim()

  return HOSTNAME_PATTERN.test(hostname) ? hostname : null
}

export function parseBoardSerial(commandOutput: string): string | null {
  const boardSerial = commandOutput.trim()

  return BOARD_SERIAL_PATTERN.test(boardSerial) ? boardSerial : null
}

export async function readBoardSerial(session: SshSession): Promise<string | null> {
  return parseBoardSerial(await withTimeout(session.exec(BOARD_SERIAL_COMMAND), IDENTITY_READ_LIMIT_MS, 'Reading the printer board serial'))
}

async function readHostname(session: SshSession): Promise<string | null> {
  return parsePrinterHostname(await withTimeout(session.exec('hostname'), IDENTITY_READ_LIMIT_MS, 'Reading the printer name'))
}

// A printer that cannot even say who it is will not run a job: the session is closed and the error
// goes to the caller.
export async function readPrinterIdentity(session: SshSession): Promise<PrinterIdentity> {
  try {
    return { hostname: await readHostname(session), boardSerial: await readBoardSerial(session) }
  } catch (identityError) {
    session.close()
    throw identityError
  }
}
