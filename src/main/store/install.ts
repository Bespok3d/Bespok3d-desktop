// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowserWindow } from 'electron'
import type { PrinterRecord } from '../printers'
import { updatePrinter } from '../printers'
import type { ReleaseChannel } from '../settings'
import type { MergedEntry, PackageTrust } from '../registry/model'
import type { InstallLog } from '@bespok3d/contract'
import { installPlugin } from '../daemon-client/client'
import { loadCatalog } from '../registry'
import { getManagedRecord } from '../daemon-client/status'
import { withFreshestRelease } from '../registry/resolve/refresh-entry'
import { discardCachedArchive, findCatalogVariant, resolveArchiveBytes } from './catalog-archive'
import type { PackageOrigin } from './catalog-variant'
import { declaresDependencies, missingDependencyIds } from './missing-deps'
import { MALFORMED_PACKAGE_PREFIX } from './malformed-package'
import { verifiedPackageTrustOrDiscard } from './package-check'
import { assertManifestFitsPrinter, assertSentBuildFitsPrinter, sentManifestOrDiscard } from './sent-build-floors'
import { assertListedRunasFitsPrinter } from './listed-runas'
import { withoutFilesThePrinterHolds } from './partial-package'
import { DependencyDidNotInstall, failedLogsAfter, ownFailure, refusedAttempt, whyItDidNotInstall } from './failed-installs'
import { watchInstallProgress } from '../daemon-client/feeds/install-progress'
import { daemonGuardMessage, readableDaemonFailure } from '../daemon-client/guard'
import { sendAppStep, sendPhaseStep, sendUpload } from './progress'
import { capsAfterInstall, capsOrFallback, recordAppliedVars } from './record-sync'
import { withPrinterVars } from './printer-vars'
import { reportEvent } from '../analytics'
import { reportErrorEvent } from '../analytics/errors'

// Every dependency is looked up and weighed against this printer before the first one goes on. Done one
// at a time, a dependency missing from the catalog or too new for this daemon was only found after the
// ones ahead of it had installed, leaving the owner a half install for a plugin that never arrived
// (main-index#6). A dependency is pulled in by the app rather than chosen by the owner, so nothing on
// screen ever showed him its floors: this is the only place they can be caught.
async function checkedDependencies(
  record: PrinterRecord,
  catalog: readonly MergedEntry[],
  channel: ReleaseChannel | undefined,
  depIds: readonly string[],
): Promise<MergedEntry[]> {
  const depEntries = depIds.map((depId) => findCatalogVariant(catalog, depId, undefined, channel))
  await Promise.all(depEntries.map((depEntry) => checkedDependency(record, depEntry)))

  return depEntries
}

// The dependency's floors are its package's own, so the package is fetched here (and cached, so the
// upload reuses it). A download that fails, or a package with no readable manifest, is the dependency
// not installing, as it is at upload time. A floor it misses refuses the install as before.
async function checkedDependency(record: PrinterRecord, depEntry: MergedEntry): Promise<void> {
  await assertListedRunasFitsPrinter(record, depEntry)
  const depManifest = await resolveArchiveBytes(depEntry)
    .then((depArchive) => sentManifestOrDiscard(depArchive, depEntry))
    .catch((error) => dependencyDidNotInstall(record.id, depEntry.name, error))
  await assertManifestFitsPrinter(record, depEntry, depManifest)
}

// The dependency is the plugin that did not install, so it keeps its own failed attempt, the way it
// would if the user had installed it first by hand; the plugin waiting on it fails right after.
function dependencyDidNotInstall(printerId: string, depId: string, error: unknown): never {
  const failure = readableDaemonFailure(error)
  recordFailedInstall(printerId, depId, failure)
  throw new DependencyDidNotInstall(depId, failure, error)
}

// The dependency's package as it goes up: downloaded, verified like any other, and without the files
// the printer already holds.
async function verifiedDependencyUpload(record: PrinterRecord, depEntry: MergedEntry): Promise<Buffer> {
  const depArchive = await resolveArchiveBytes(depEntry)
  await verifiedPackageTrustOrDiscard(depArchive, depEntry)

  return withoutFilesThePrinterHolds(record, depEntry.name, depArchive)
}

// A dependency with the settings the printer holds for it and the defaults it declares, the way the
// plugin the user picked goes. Sent bare, a dependency refused for a missing value was refused the same
// way on every retry.
interface DependencyToInstall {
  depEntry: MergedEntry
  vars?: Record<string, string>
}

// Every dependency's settings are read before the first one goes on: a read that failed part way
// through the installs would leave the owner a half install for a plugin that never arrived.
function withDependencySettings(record: PrinterRecord, depEntries: readonly MergedEntry[]): Promise<DependencyToInstall[]> {
  return Promise.all(depEntries.map((depEntry) => dependencySettings(record, depEntry)))
}

async function dependencySettings(record: PrinterRecord, depEntry: MergedEntry): Promise<DependencyToInstall> {
  const dependencyRequest: { pluginId: string; vars?: Record<string, string> } = { pluginId: depEntry.name }
  const { vars } = await withPrinterVars(record, dependencyRequest, depEntry).catch((error) => dependencyDidNotInstall(record.id, depEntry.name, error))

  return { depEntry, vars }
}

// Deps install one at a time, in order (a dependency must be on the printer before the plugin that
// needs it), so this walks the list head-then-tail by recursion rather than firing them concurrently.
async function installDepsInOrder(
  win: BrowserWindow,
  record: PrinterRecord,
  pluginId: string,
  remaining: readonly DependencyToInstall[],
): Promise<void> {
  const [dependency, ...rest] = remaining
  if (dependency === undefined) return

  const { depEntry, vars } = dependency
  const depId = depEntry.name
  sendAppStep(win, record.id, pluginId, 'installing_dependency', { dependency: depId })
  // A dependency is a package like any other and reaches the printer the same way, so it faces the
  // same verification. Its derived tier is not recorded: provenance is tracked for what the user chose
  // to install, and a refusal here aborts the whole install before anything of the plugin itself lands.
  // Its download is part of that attempt: a dependency that could not be fetched did not install either.
  await verifiedDependencyUpload(record, depEntry)
    .then((depUpload) => installPlugin(record, depUpload, depId, vars))
    .catch((error) => dependencyDidNotInstall(record.id, depId, error))

  return installDepsInOrder(win, record, pluginId, rest)
}

// The dependencies this printer does not have yet, which are the ones this install will put on it: a
// dependency that installs here is a plugin that just installed, so an earlier failed attempt of it is
// no longer about anything. What the package itself declares in the catalog counts as much as what the
// window asked with, so a requirement the window's list never knew about is still met.
//
// Reading the printer is only ever about a package that declares something, so a plugin that depends on
// nothing never asks.
// The read is also allowed to fail: it happens BEFORE a single byte is sent, and a printer whose jinni
// is mid-restart answers it with a 500. Letting that abort marked the plugin as failed to install when
// nothing had been attempted, so an unreadable printer falls back to the set last known instead.
async function missingDepIds(
  record: PrinterRecord,
  catalog: readonly MergedEntry[],
  pluginId: string,
  origin: PackageOrigin,
  depIds?: string[],
): Promise<string[]> {
  const declaredDeps = depIds ?? []
  if (!declaresDependencies(catalog, pluginId, declaredDeps, origin)) return []

  const alreadyInstalled = (await capsOrFallback(record, {})).installedIds

  return missingDependencyIds(catalog, pluginId, declaredDeps, alreadyInstalled, origin)
}

interface SentPackage {
  log: InstallLog
  packageTrust: PackageTrust
}

async function sendPackageOnce(
  win: BrowserWindow,
  record: PrinterRecord,
  entry: MergedEntry,
  pluginId: string,
  vars?: Record<string, string>,
): Promise<SentPackage> {
  const b3Data = await resolveArchiveBytes(entry)
  // Verification sits between resolution and upload so it covers every way the bytes arrived: a
  // bundled read, a fresh download, and a cache hit alike. The cache is ordinary local disk, so a
  // buffer that verified when it was written proves nothing about the file being read back now.
  const packageTrust = await verifiedPackageTrustOrDiscard(b3Data, entry)
  const upload = await withoutFilesThePrinterHolds(record, pluginId, b3Data)
  const closeProgress = await watchInstallProgress(record, (event) => {
    if (event.type === 'phase' && event.phase) sendPhaseStep(win, record.id, pluginId, event.phase)
  })
  const log: InstallLog = await installPlugin(record, upload, pluginId, vars, (sent, total) => sendUpload(win, record.id, sent, total)).finally(closeProgress)

  return { log, packageTrust }
}

function isMalformedPackageRefusal(failure: unknown): boolean {
  return daemonGuardMessage(failure)?.startsWith(MALFORMED_PACKAGE_PREFIX) ?? false
}

// Send the package to the printer, and when the printer refuses the bytes as malformed, send the
// freshly downloaded copy instead. The download cache is keyed by plugin name and version, so a
// package rebuilt and re-released at the same version is handed back from the cache for good: the
// user would be stuck on a refusal the current release does not have, with no way to reach it. The
// printer's refusal is the proof that copy is wrong, so it is thrown away and the download happens
// again, once. A freshly downloaded package refused the same way is a defect in the release itself
// and propagates, and so does a refusal of a package that was never downloaded (a bundled one). The
// fresh copy is a new build as far as anyone knows, so its own floors are weighed again before it goes.
function sendPackage(
  win: BrowserWindow,
  record: PrinterRecord,
  entry: MergedEntry,
  pluginId: string,
  vars?: Record<string, string>,
): Promise<SentPackage> {
  return sendPackageOnce(win, record, entry, pluginId, vars).catch((refusal) => {
    if (!isMalformedPackageRefusal(refusal)) throw refusal
    if (!discardCachedArchive(entry)) throw refusal

    return resendFreshPackage(win, record, entry, pluginId, vars)
  })
}

async function resendFreshPackage(
  win: BrowserWindow,
  record: PrinterRecord,
  entry: MergedEntry,
  pluginId: string,
  vars?: Record<string, string>,
): Promise<SentPackage> {
  await assertSentBuildFitsPrinter(record, entry, await resolveArchiveBytes(entry))

  return sendPackageOnce(win, record, entry, pluginId, vars)
}

async function runStoreInstall(
  win: BrowserWindow,
  printerId: string,
  pluginId: string,
  vars?: Record<string, string>,
  depIds?: string[],
  sourceUrl?: string,
  channel?: ReleaseChannel,
): Promise<{ installedIds: string[]; log: InstallLog }> {
  const record = getManagedRecord(printerId)
  const catalog = (await loadCatalog()).plugins
  const missingDeps = await missingDepIds(record, catalog, pluginId, { sourceUrl, channel }, depIds)
  // Asked afresh, not taken from the list: the store page showed whatever this plugin's repo last
  // released, so the install has to fetch that same release or the owner gets an older build than the
  // number he clicked. A repo that cannot answer leaves the listed entry as it was.
  const entry = await withFreshestRelease(findCatalogVariant(catalog, pluginId, sourceUrl, channel))
  // The floors are the ones the build about to be sent declares in its own manifest, read after the
  // fresh-release read: the release the store page listed and the release about to be installed can be
  // different builds with different floors, and the one that matters is the one going onto the printer.
  // It is asked before the dependencies go on, or a plugin this daemon is too old to run still leaves
  // its dependencies behind on the printer: things the owner never chose, for a plugin he did not get.
  //
  // This is also the path the daemon's own store card takes. A daemon whose support-package floor this
  // printer misses is refused here, so the Update button on that card cannot hand a printer a daemon
  // that will then refuse to be driven by the adapter already on it.
  await assertListedRunasFitsPrinter(record, entry)
  await assertSentBuildFitsPrinter(record, entry, await resolveArchiveBytes(entry))
  // Read before any dependency goes on, so a printer that will not say what it keeps leaves nothing
  // behind. The plugin's own read goes first: a printer that answers nothing is refused for the plugin
  // the user picked, and no dependency he never chose is filed as failed.
  const { vars: sentVars } = await withPrinterVars(record, { pluginId, vars }, entry)
  const dependencies = await withDependencySettings(record, await checkedDependencies(record, catalog, channel, missingDeps))
  await installDepsInOrder(win, record, pluginId, dependencies)
  sendAppStep(win, printerId, pluginId, 'sending')
  const { log, packageTrust } = await sendPackage(win, record, entry, pluginId, sentVars)
  sendAppStep(win, printerId, pluginId, 'updating_list')
  // The install succeeded on the device, so its source/channel provenance is now true regardless of
  // whether the follow-up capabilities fetch works. Record it independently: a transient post-install
  // fetch failure (a service the plugin restarted is still settling) must never strand the plugin as
  // "not from a listed source" with no recorded origin. The provenance merges onto the freshly read
  // record so a status ping that landed during this install (a separate field) is not clobbered.
  const parsed = await capsAfterInstall(record, pluginId, entry.version)
  updatePrinter(printerId, (current) => ({
    ...parsed,
    installedSources: { ...current.installedSources, [pluginId]: entry.registry_url },
    installedChannels: { ...current.installedChannels, [pluginId]: entry.channel as ReleaseChannel },
    installedPackageTrust: { ...current.installedPackageTrust, [pluginId]: packageTrust },
    installLogs: { ...current.installLogs, [pluginId]: log },
    // These installed, so whatever an earlier attempt of them failed at is no longer about anything.
    failedInstallLogs: failedLogsAfter(current, [], [...missingDeps, pluginId], Date.now()),
    ...recordAppliedVars(current, pluginId, sentVars, new Date().toISOString()),
  }))

  // One plugin, one event: the dependencies that came along with it are not plugins the user chose.
  reportEvent('plugin_installed', {})

  return { installedIds: parsed.installedIds, log }
}

// A plugin that did not install leaves the same trace whether the user installed it on its own or in a
// batch: the reason it failed, kept on the printer until that plugin installs. The plugin's own install
// log is untouched, so a refused UPDATE never overwrites the log of the version already on the printer.
function recordFailedInstall(printerId: string, pluginId: string, failure: unknown): void {
  const attempt = refusedAttempt(pluginId, whyItDidNotInstall(failure))

  updatePrinter(printerId, (current) => ({ failedInstallLogs: failedLogsAfter(current, [attempt], [], Date.now()) }))
}

export function installGuarded(
  ...args: Parameters<typeof runStoreInstall>
): Promise<{ installedIds: string[]; log: InstallLog }> {
  const [, printerId, pluginId] = args

  return runStoreInstall(...args).catch((error) => {
    const failure = readableDaemonFailure(error)

    recordFailedInstall(printerId, pluginId, failure)
    // An install the user asked for did not land. The kind of failure only: the message names the
    // plugin, the printer, and sometimes a path on the printer's own filesystem.
    reportErrorEvent(ownFailure(error), 'plugin-install')
    throw failure
  })
}
