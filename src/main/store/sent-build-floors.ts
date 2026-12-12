// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The floors that decide an install are the ones the build being sent declares in its own manifest,
// never the ones a list printed beside an entry. A list describes the build it listed; once the store
// has moved that entry up to a newer release of the repo, the listed floors describe a different build.
// Checked against the list, a newer release that raised its floor went onto a printer too old to run
// it, and a release that dropped a floor was refused for a floor it no longer has.
import { app } from 'electron'
import type { PrinterRecord } from '../printers'
import type { IndexEntry, MergedEntry } from '../registry/model'
import type { StoredManifest } from '../registry/local/b3-manifest'
import { needsNewerApp } from '../registry/resolve/app-floor'
import { declaredRunasClasses } from '@bespok3d/contract'
import type { PrinterFit } from '../compat'
import type { PackageFloors } from '../compat/guard'
import { assertPackageFitsPrinter, assertPrinterMeetsPackageFloors } from '../compat'
import { discardCachedArchive } from './catalog-archive'
import { PackageRefusedError } from './package-refused'
import { packageManifest } from './verify-package'

// An unreadable manifest is a refused package, and a refused package's downloaded copy is thrown away
// so the next attempt fetches the file again rather than meeting the same refusal.
export function sentManifestOrDiscard(archiveBytes: Buffer, entry: MergedEntry): StoredManifest {
  try {
    return packageManifest(archiveBytes, entry.name)
  } catch (refusal) {
    discardCachedArchive(entry)
    throw refusal
  }
}

// Named after the entry, not the manifest: a manifest naming another plugin is refused by the
// verification that follows, and this sentence must not put that other name in front of the owner.
function floorsOf(manifest: StoredManifest, entry: MergedEntry): PackageFloors {
  return {
    name: entry.name,
    min_daemon_version: manifest.min_daemon_version,
    min_jinni_version: manifest.min_jinni_version,
    runas_classes: declaredRunasClasses(manifestServices(manifest)),
  }
}

function manifestServices(manifest: StoredManifest): unknown[] {
  const services = manifest.install.service

  return Array.isArray(services) ? services : []
}

function assertAppMeetsFloor(manifest: StoredManifest, entry: MergedEntry): void {
  const held = needsNewerApp({ ...manifest, name: entry.name } as IndexEntry, app.getVersion())
  if (!held) return

  throw new PackageRefusedError(
    `${held.name} ${held.version} needs the Bespok3d app at ${held.minAppVersion} or newer. Update the app, then install ${held.name}.`,
  )
}

// The single install's check on a manifest already read. The printer is asked what it runs only when
// the build declares a floor or a kind of user other than root.
export async function assertManifestFitsPrinter(
  record: PrinterRecord,
  entry: MergedEntry,
  manifest: StoredManifest,
): Promise<void> {
  assertAppMeetsFloor(manifest, entry)
  await assertPrinterMeetsPackageFloors(record, floorsOf(manifest, entry))
}

export function assertSentBuildFitsPrinter(
  record: PrinterRecord,
  entry: MergedEntry,
  archiveBytes: Buffer,
): Promise<void> {
  return assertManifestFitsPrinter(record, entry, sentManifestOrDiscard(archiveBytes, entry))
}

// The batch's check, against bytes it already holds and a printer it read once for every package.
export function assertSentBuildFitsReadPrinter(
  archiveBytes: Buffer,
  entry: MergedEntry,
  printer: PrinterFit,
): void {
  const manifest = sentManifestOrDiscard(archiveBytes, entry)
  assertAppMeetsFloor(manifest, entry)
  assertPackageFitsPrinter(floorsOf(manifest, entry), printer)
}
