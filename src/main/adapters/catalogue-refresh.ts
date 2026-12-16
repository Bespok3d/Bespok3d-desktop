// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Brings the adapter catalogue in line with the official list each time the store's lists are read.
// A new adapter shows up by itself, since it changes no printer. For an adapter already held, the user
// has the final say: an update, a pulled version or a pulled adapter becomes an offer they act on, and
// the copy in use stays until they do. A list that cannot be read changes nothing. An adapter the list
// dropped that this build does not ship and no enrolled printer uses leaves the app. One this build
// ships is not the list's to drop: only a pulled version of it is offered.
import { loadPrinters } from '../printers/store'
import type { FetchedRegistry, RegistryRef } from '../registry/model'
import { removeStoredAdapter } from './adapter-store'
import { bundledAdapter } from './bundled-adapters'
import { forgetAdapter, getAdapter, listAdapters } from './catalogue'
import { openChosenAdapter, placesDeps, productionPlaces } from './index'
import type { AdapterLoadDeps, AdapterPlaces } from './index'
import { adapterOffer, setAdapterOffer } from './offers'
import type { AdapterOffer, AnsweredListing } from './offers'
import { adaptersBeingEnrolled } from './enrolling-adapters'
import { officialAdapterIds, officialNamesAdapter, officialPulledReason } from './official-listing'
import type { ListingSources } from './official-listing'

// The store asks for its lists from several screens at once; they share the pass already running
// rather than download the same copy side by side. A request that comes while a pass runs may carry a
// change that pass started too early to see, so one more pass follows it, shared by every such request.
var runningPass: Promise<void> | null = null
var followUpPass: Promise<void> | null = null

interface RefreshPass {
  places: AdapterPlaces
  deps: AdapterLoadDeps
  adaptersInUse: Set<string>
}

export function refreshAdapterCatalogue(places: AdapterPlaces = productionPlaces(), adaptersInUse: () => string[] = enrolledAdapterIds): Promise<void> {
  if (!runningPass) return startPass(places, adaptersInUse)
  followUpPass ??= runningPass.then(() => runFollowUp(places, adaptersInUse))

  return followUpPass
}

// A pass that fails as a whole leaves the catalogue as it was; the store's lists still load.
function startPass(places: AdapterPlaces, adaptersInUse: () => string[]): Promise<void> {
  runningPass = refreshOnce(places, adaptersInUse)
    .catch((passError: unknown) => console.warn(`[adapters] the adapter list could not be refreshed: ${String(passError)}`))
    .finally(() => {
      runningPass = null
    })

  return runningPass
}

function runFollowUp(places: AdapterPlaces, adaptersInUse: () => string[]): Promise<void> {
  followUpPass = null

  return startPass(places, adaptersInUse)
}

// A printer being enrolled is not saved yet, but its adapter is already in use.
function enrolledAdapterIds(): string[] {
  return [...loadPrinters().map((record) => record.adapter), ...adaptersBeingEnrolled()]
}

async function refreshOnce(places: AdapterPlaces, adaptersInUse: () => string[]): Promise<void> {
  const onePassPlaces = { ...places, sources: fetchedOncePerPass(places.sources) }
  const pass: RefreshPass = { places: onePassPlaces, deps: placesDeps(onePassPlaces), adaptersInUse: new Set(adaptersInUse()) }
  const listedIds = await officialAdapterIds(onePassPlaces.sources)
  const heldIds = listAdapters().map((adapter) => adapter.id)
  await Promise.all([...new Set([...listedIds, ...heldIds])].map((adapterId) => refreshAdapter(adapterId, pass)))
}

// One pass asks each list once, however many adapters it lists, so every adapter is weighed against
// the same answer.
function fetchedOncePerPass(sources: ListingSources): ListingSources {
  const fetchedLists = new Map<string, Promise<FetchedRegistry>>()

  return { ...sources, fetchList: (ref) => fetchListOnce(fetchedLists, sources, ref) }
}

function fetchListOnce(fetchedLists: Map<string, Promise<FetchedRegistry>>, sources: ListingSources, ref: RegistryRef): Promise<FetchedRegistry> {
  const fetched = fetchedLists.get(ref.url) ?? sources.fetchList(ref)
  fetchedLists.set(ref.url, fetched)

  return fetched
}

// One adapter whose package fails its proof stays as it was, never the others with it.
async function refreshAdapter(adapterId: string, pass: RefreshPass): Promise<void> {
  const held = getAdapter(adapterId)
  try {
    await (held ? weighHeldAdapter(adapterId, held.version, pass) : openChosenAdapter(adapterId, pass.deps))
  } catch (refreshError) {
    pass.deps.log(`[adapters] ${adapterId} could not be refreshed from the list: ${String(refreshError)}`)
  }
}

async function weighHeldAdapter(adapterId: string, heldVersion: string, pass: RefreshPass): Promise<void> {
  const listing = await pass.deps.listing(adapterId)
  if (listing.state === 'unreachable') return
  const offer = await offerForHeld(adapterId, heldVersion, listing, pass)
  if (offer?.kind === 'pulled' && isRemovable(adapterId, pass)) removeGoneAdapter(adapterId, pass)
  else setAdapterOffer(adapterId, offer)
}

// An adapter whose every listed version needs a newer app or SDK is waiting for an app update, not
// pulled: it gets no offer, and it is never removed.
async function offerForHeld(adapterId: string, heldVersion: string, listing: AnsweredListing, pass: RefreshPass): Promise<AdapterOffer | null> {
  if (listing.state === 'absent' && (await officialNamesAdapter(adapterId, pass.places.sources))) return null
  const pulledReason = await officialPulledReason(adapterId, heldVersion, pass.places.sources)
  if (isShippedOnly(adapterId, listing, pulledReason, pass)) return null

  return adapterOffer(listing, heldVersion, pulledReason)
}

// An adapter this build ships comes with the app, not from the list, so its absence from the list
// says nothing about it: only a version the list marks pulled is news to the user.
function isShippedOnly(adapterId: string, listing: AnsweredListing, pulledReason: string | undefined, pass: RefreshPass): boolean {
  return listing.state === 'absent' && pulledReason === undefined && bundledAdapter(adapterId, pass.places.registryDir) !== null
}

function isRemovable(adapterId: string, pass: RefreshPass): boolean {
  return !pass.adaptersInUse.has(adapterId) && bundledAdapter(adapterId, pass.places.registryDir) === null
}

function removeGoneAdapter(adapterId: string, pass: RefreshPass): void {
  forgetAdapter(adapterId)
  removeStoredAdapter(pass.places.storeRoot, adapterId)
  setAdapterOffer(adapterId, null)
}
