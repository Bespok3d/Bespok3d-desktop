// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The compatibility floor, enforced where the bytes actually leave for the printer.
//
// It used to be checked in one place only: the store card's button. Every other way a package reaches
// a printer walked straight past it. Recovery after a firmware update, a bundled first install, a
// dependency pulled in by another plugin and a sideloaded .b3 all install through the same code the
// card does, and none of them go through the card. Guarding the install path closes all of them at
// once, and the card now reaches the same verdict rather than owning it.
import type { PrinterRecord } from '../printers'
import { declaredDaemonFloor, declaredJinniFloor, isDaemonVersionAtLeast } from '@bespok3d/contract'
import { packageFloorRefusal, packageJinniFloorRefusal } from './floors'
import type { PrinterCompatFacts } from './reported'
import { askPrinterCompat } from './reported'
import { needsMappedRunasUser, packageRunasRefusal, RUNAS_DAEMON_FLOOR } from './runas-fit'

// A package that does not fit the pair this printer is running. Its own class so the install path can
// tell a refusal it made itself from one the printer sent back.
export class PackageDoesNotFitPrinter extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PackageDoesNotFitPrinter'
  }
}

export interface PackageFloors {
  name: string
  min_daemon_version?: unknown
  min_jinni_version?: unknown
  runas_classes?: unknown
}

// What a package is weighed against: the pair this printer runs and the kinds of user it offers.
export type PrinterFit = Pick<PrinterCompatFacts, 'pair' | 'capabilityFlags'>

// The daemon floor a package declares, raised to the first daemon that honours `runas` when one of its
// services needs a user mapped.
function daemonFloorOf(entry: PackageFloors): string | null {
  const declared = declaredDaemonFloor(entry)
  if (!needsMappedRunasUser(entry.runas_classes)) return declared

  return declared && isDaemonVersionAtLeast(declared, RUNAS_DAEMON_FLOOR) ? declared : RUNAS_DAEMON_FLOOR
}

// Refuse before a byte is sent when either half of this printer is older than the package demands. A
// package declares the oldest daemon it runs against and the oldest support package it will drive, and
// BOTH have to hold: a daemon sent to a printer whose support package it will then refuse to drive
// leaves that printer enrolled and unmanageable, which is the same broken pair from the other side.
//
// A package also needs a user on this printer for every kind of user its services run as, so it is
// refused here rather than by the printer after the download. The store card does not weigh this one.
//
// Everything is read from the printer now, not from the record, in one pass, and a printer that will
// not answer is not refused.
export async function assertPrinterMeetsPackageFloors(
  record: PrinterRecord,
  entry: PackageFloors,
): Promise<void> {
  if (!declaredDaemonFloor(entry) && !declaredJinniFloor(entry) && !needsMappedRunasUser(entry.runas_classes)) return

  return assertPackageFitsPrinter(entry, await askPrinterCompat(record))
}

// The same verdict against a printer that has already been read. A batch weighs many packages against
// one printer, and asking that printer what it is running once per package would be the same two reads
// over and over: the printer is read once for the batch and every package is judged against it here, so
// the refusal a batch makes and the refusal a single install makes are the one sentence, from one place.
export function assertPackageFitsPrinter(entry: PackageFloors, printer: PrinterFit): void {
  const refusal = packageFloorRefusal(entry.name, daemonFloorOf(entry), printer.pair.daemonVersion)
    ?? packageJinniFloorRefusal(entry.name, declaredJinniFloor(entry), printer.pair.jinniVersion)
    ?? packageRunasRefusal(entry.name, entry.runas_classes, printer.capabilityFlags)
  if (refusal) throw new PackageDoesNotFitPrinter(refusal)
}
