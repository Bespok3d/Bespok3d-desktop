// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The kinds of user a list entry says its plugin runs as, weighed before the package is downloaded: a
// printer with no user for one of them is refused without fetching a byte. Only these, not the listed
// floors: the floors are weighed on the package's own manifest once it is here. A sideloaded or bundled
// entry carries the same field, built from its manifest, and an entry moved up to a newer release than
// the list describes carries none, so it is weighed only on the manifest it sends.
import type { PrinterRecord } from '../printers'
import type { MergedEntry } from '../registry/model'
import type { PackageFloors } from '../compat/guard'
import { assertPrinterMeetsPackageFloors } from '../compat'

export function listedRunasOf(entry: MergedEntry): PackageFloors {
  return { name: entry.name, runas_classes: entry.runas_classes }
}

export function assertListedRunasFitsPrinter(record: PrinterRecord, entry: MergedEntry): Promise<void> {
  return assertPrinterMeetsPackageFloors(record, listedRunasOf(entry))
}
