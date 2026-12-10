// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Picks and proves the adapter copy one job runs. Called once at job start: the copy chosen here is
// the one the whole job uses, even if a newer one is published while it runs. The client source it
// returns is what the adapter sandbox runs.
import { readFileSync } from 'fs'
import { app } from 'electron'
import { userDataPath } from '../app-paths'
import { APP_CHANNEL } from '../channel'
import { bundledRegistryDir } from '../registry/bundled-dir'
import { readReleaseAsset } from '../registry/asset-read'
import { fetchGitHostRegistry } from '../registry/resolve/fetch'
import { OFFICIAL_LIST_PUBLIC_KEY } from '../registry/resolve/verify'
import { openAdapterPackage } from './adapter-package'
import type { OpenedAdapter } from './adapter-package'
import { rememberAdapter } from './catalogue'
import { readLastChosen, readStoredCopy, saveDownloadedCopy, storedVersions, writeLastChosen } from './adapter-store'
import { bundledAdapter } from './bundled-adapters'
import type { BundledAdapter } from './bundled-adapters'
import { chooseAdapterCopy, existingCopy } from './copy-choice'
import type { AdapterListing, CopiesAtHand, CopyChoice, ExistingCopy, PresentCopy } from './copy-choice'
import { officialAdapterListing, officialListRefs } from './official-listing'

export interface AdapterLoadDeps {
  storeRoot: string
  registryDir: string
  listing: (adapterId: string) => Promise<AdapterListing>
  download: (downloadUrl: string) => Promise<Buffer>
  orgKey: string
  log: (message: string) => void
}

interface LoadContext {
  adapterId: string
  bundled: BundledAdapter | null
  deps: AdapterLoadDeps
}

export async function openChosenAdapter(adapterId: string, deps: AdapterLoadDeps = productionDeps()): Promise<OpenedAdapter> {
  const bundled = bundledAdapter(adapterId, deps.registryDir)
  const atHand = copiesAtHand(adapterId, bundled, deps.storeRoot)
  const choice = chooseAdapterCopy(await deps.listing(adapterId), atHand)
  const context: LoadContext = { adapterId, bundled, deps }
  const opened = choice.source === 'download' ? await openDownloadedOrExisting(choice, atHand, context) : await openPresentCopy(choice, context)
  writeLastChosen(deps.storeRoot, adapterId, { version: opened.version, bundledVersion: bundled?.version ?? null })
  rememberAdapter(opened)

  return opened
}

// The copy a job would run with no list to ask, for the app's startup, which must not wait on the
// network to show the adapters it already holds.
export async function openExistingAdapter(adapterId: string, deps: AdapterLoadDeps = productionDeps()): Promise<OpenedAdapter> {
  const bundled = bundledAdapter(adapterId, deps.registryDir)

  return openPresentCopy(existingCopy(copiesAtHand(adapterId, bundled, deps.storeRoot)), { adapterId, bundled, deps })
}

// The floor this build ships, whatever was chosen since: the last way back to stock firmware.
export async function openBundledAdapter(adapterId: string, deps: AdapterLoadDeps = productionDeps()): Promise<OpenedAdapter> {
  const bundled = bundledAdapter(adapterId, deps.registryDir)
  if (!bundled) throw new Error(`The bundled ${adapterId} adapter is missing from this build`)

  return openPresentCopy({ source: 'bundled', version: bundled.version }, { adapterId, bundled, deps })
}

function copiesAtHand(adapterId: string, bundled: BundledAdapter | null, storeRoot: string): CopiesAtHand {
  return {
    bundledVersion: bundled?.version ?? null,
    storedVersions: storedVersions(storeRoot, adapterId),
    lastChosen: readLastChosen(storeRoot, adapterId),
  }
}

// A download that fails to arrive is the same as an unreachable list: the job runs the copy it
// already has. A download that arrives but fails its proof is refused outright, never swapped for
// another copy, because it means the published package is wrong and someone has to look at it.
async function openDownloadedOrExisting(
  choice: Extract<CopyChoice, { source: 'download' }>,
  atHand: CopiesAtHand,
  context: LoadContext,
): Promise<OpenedAdapter> {
  const archiveBytes = await context.deps.download(choice.downloadUrl).catch((downloadError: unknown) => {
    context.deps.log(`[adapters] ${context.adapterId} ${choice.version} could not be downloaded: ${String(downloadError)}`)

    return null
  })
  if (!archiveBytes) return openPresentCopy(existingCopy(atHand), context)
  const opened = await openAdapterPackage(archiveBytes, { id: context.adapterId, version: choice.version }, context.deps.orgKey)
  saveDownloadedCopy(context.deps.storeRoot, context.adapterId, choice.version, archiveBytes)

  return opened
}

async function openPresentCopy(choice: ExistingCopy, context: LoadContext): Promise<OpenedAdapter> {
  if (choice.source === 'none') throw new Error(`No copy of the ${context.adapterId} adapter is available. Connect to the internet and try again.`)

  return openAdapterPackage(presentCopyBytes(choice, context), { id: context.adapterId, version: choice.version }, context.deps.orgKey)
}

function presentCopyBytes(choice: PresentCopy, context: LoadContext): Buffer {
  if (choice.source === 'stored') return readStoredCopy(context.deps.storeRoot, context.adapterId, choice.version)
  if (!context.bundled) throw new Error(`The bundled ${context.adapterId} adapter is missing from this build`)

  return readFileSync(context.bundled.archivePath)
}

export function productionDeps(): AdapterLoadDeps {
  const officialRefs = officialListRefs(APP_CHANNEL)

  return {
    storeRoot: userDataPath('adapters'),
    registryDir: bundledRegistryDir(),
    listing: (adapterId) => officialAdapterListing(adapterId, { officialRefs, fetchList: fetchGitHostRegistry, runningAppVersion: app.getVersion() }),
    download: readReleaseAsset,
    orgKey: OFFICIAL_LIST_PUBLIC_KEY,
    log: (message) => console.warn(message),
  }
}
