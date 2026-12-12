// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// What the official list offers the user for an adapter this computer holds. The app never acts on an
// offer by itself: the user has the final say, so the copy a printer runs changes only when they press
// the update or rollback button. A pulled adapter has nothing to move to; the user is only told.
import { compareSemanticVersions } from '@bespok3d/contract'
import type { AdapterListing } from './copy-choice'

export type AdapterOffer =
  | { kind: 'update', version: string, pulledReason?: string }
  | { kind: 'rollback', version: string, pulledReason?: string }
  | { kind: 'pulled', pulledReason?: string }

export type AnsweredListing = Exclude<AdapterListing, { state: 'unreachable' }>

const OFFERS = new Map<string, AdapterOffer>()

// The reason is the one published for the version the user holds: it says why that copy should go.
export function adapterOffer(listing: AnsweredListing, heldVersion: string, heldPulledReason: string | undefined): AdapterOffer | null {
  const reason = heldPulledReason === undefined ? {} : { pulledReason: heldPulledReason }
  if (listing.state === 'absent') return { kind: 'pulled', ...reason }
  const listedAgainstHeld = compareSemanticVersions(listing.version, heldVersion)
  if (listedAgainstHeld === 0) return null

  return { kind: listedAgainstHeld > 0 ? 'update' : 'rollback', version: listing.version, ...reason }
}

export function setAdapterOffer(adapterId: string, offer: AdapterOffer | null): void {
  if (offer) OFFERS.set(adapterId, offer)
  else OFFERS.delete(adapterId)
}

export function adapterOfferFor(adapterId: string): AdapterOffer | undefined {
  return OFFERS.get(adapterId)
}
