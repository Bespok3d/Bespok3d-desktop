// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Picks and proves an adapter copy, and the client source it returns is what the adapter sandbox runs.
// A job opens its copy once at start and uses it to the end, even if a newer one is published while it
// runs. Moving to the copy the list offers is the user's call, behind the update and rollback buttons;
// the catalogue refresh also uses that path to pick up an adapter this computer has never held.
import { readFileSync } from 'fs'
import { app } from 'electron'
import { userDataPath } from '../app-paths'
import { APP_CHANNEL } from '../channel'
import { bundledRegistryDir } from '../registry/bundled-dir'
import { devDoorsCompiledIn } from '../registry/dev-sources'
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
import type { ListingSources } from './official-listing'
import { simulatedList, simulatedPlaces } from './simulated-list'

export interface AdapterLoadDeps {
  storeRoot: string
  registryDir: string
  listing: (adapterId: string) => Promise<AdapterListing>
  download: (downloadUrl: string) => Promise<Buffer>
  orgKey: string
  ownDevBuild?: boolean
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

// The copy the user last chose, for a job: a newer or pulled version on the list never changes it, the
// user does by pressing the update or rollback button. Only an adapter this computer has no copy of yet
// is fetched from the list, so a printer can be enrolled with an adapter the user has just seen appear.
export async function openUsersAdapter(adapterId: string, deps: AdapterLoadDeps = productionDeps()): Promise<OpenedAdapter> {
  const bundled = bundledAdapter(adapterId, deps.registryDir)
  const choice = existingCopy(copiesAtHand(adapterId, bundled, deps.storeRoot))
  if (choice.source === 'none') return openChosenAdapter(adapterId, deps)
  const opened = await openPresentCopy(choice, { adapterId, bundled, deps })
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

  const ownDevBuild = choice.source === 'bundled' && context.deps.ownDevBuild === true

  return openAdapterPackage(presentCopyBytes(choice, context), { id: context.adapterId, version: choice.version }, context.deps.orgKey, ownDevBuild)
}

function presentCopyBytes(choice: PresentCopy, context: LoadContext): Buffer {
  if (choice.source === 'stored') return readStoredCopy(context.deps.storeRoot, context.adapterId, choice.version)
  if (!context.bundled) throw new Error(`The bundled ${context.adapterId} adapter is missing from this build`)

  return readFileSync(context.bundled.archivePath)
}

// Where one run of the app finds its adapters: the lists it asks, the folder it keeps copies in, the
// copies this build ships, and the key that proves them.
export interface AdapterPlaces {
  sources: ListingSources
  storeRoot: string
  registryDir: string
  orgKey: string
  // True only in a dev run, where the bundle is the developer's own unsigned build.
  ownDevBuild?: boolean
}

export function productionDeps(): AdapterLoadDeps {
  return placesDeps(productionPlaces())
}

export function placesDeps(places: AdapterPlaces): AdapterLoadDeps {
  return {
    storeRoot: places.storeRoot,
    registryDir: places.registryDir,
    listing: (adapterId) => officialAdapterListing(adapterId, places.sources),
    download: readReleaseAsset,
    orgKey: places.orgKey,
    ownDevBuild: places.ownDevBuild,
    log: (message) => console.warn(message),
  }
}

export function productionPlaces(): AdapterPlaces {
  const simulated = simulatedList()
  if (simulated) return simulatedPlaces(simulated, app.getVersion())

  return {
    sources: { officialRefs: officialListRefs(APP_CHANNEL), fetchList: fetchGitHostRegistry, runningAppVersion: app.getVersion() },
    storeRoot: userDataPath('adapters'),
    registryDir: bundledRegistryDir(),
    orgKey: OFFICIAL_LIST_PUBLIC_KEY,
    ownDevBuild: devDoorsCompiledIn(),
  }
}
