// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ServiceReach } from './reach-note'

// Answering at all is what the plugin needs, so a redirect counts; an error code means something is
// there but not serving this address, which is worth saying and never worth blocking on.
const FIRST_ERROR_CODE = 400

// The plugin uses the address from the printer, so the printer tries it: an address this computer
// reaches can still be out of the printer's reach, and the other way around. `typed` is what the
// field holds, so the answer can be matched to it; `webAddressOf` turns it into what the printer is
// asked, or null when it is not an address, which is then never asked about.
export async function reachFromPrinter(
  typed: string,
  webAddressOf: (typed: string) => string | null,
  printerId?: string,
): Promise<ServiceReach | null> {
  const webAddress = webAddressOf(typed)
  if (!webAddress) return null
  if (!printerId) return { address: typed, answered: false, unasked: true }
  const printerReach = await window.b3d.net.askPrinterToReach(printerId, webAddress)
  if (!printerReach.asked) return { address: typed, answered: false, unasked: true }
  if (printerReach.httpCode === null) return { address: typed, answered: false }

  return { address: typed, answered: printerReach.httpCode < FIRST_ERROR_CODE, httpCode: printerReach.httpCode }
}
