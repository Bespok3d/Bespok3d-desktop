// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ServiceReach } from './reach-note'

// Answering at all is what the plugin needs, so a redirect counts; an error code means something is
// there but not serving this address, which is worth saying and never worth blocking on.
const FIRST_ERROR_CODE = 400

// The plugin uses the address from the printer, so the printer tries it: an address this computer
// reaches can still be out of the printer's reach, and the other way around. `webAddress` is what
// the printer is asked, or null when the field holds nothing usable, which is then never asked about.
// The answer carries the address it is about, so a field that has moved on can tell it is stale.
export async function reachFromPrinter(webAddress: string | null, printerId?: string): Promise<ServiceReach | null> {
  if (!webAddress) return null
  if (!printerId) return { address: webAddress, answered: false, unasked: true }
  const printerReach = await window.b3d.net.askPrinterToReach(printerId, webAddress)
  if (!printerReach.asked) return { address: webAddress, answered: false, unasked: true }
  if (printerReach.httpCode === null) return { address: webAddress, answered: false }

  return { address: webAddress, answered: printerReach.httpCode < FIRST_ERROR_CODE, httpCode: printerReach.httpCode }
}
