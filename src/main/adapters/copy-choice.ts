// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Which copy of an adapter a job runs, decided once at job start from what the official list says and
// what this computer already holds. The list is the authority when it answers: its version is used even
// when it is older than the copy the app shipped with, because an older listed version means the newer
// one was pulled. When the list cannot be read, or no longer lists the adapter, the copy already in use
// stays in use, so a pulled adapter never takes a working printer away.
import { compareSemanticVersions } from '@bespok3d/contract'

export type AdapterListing =
  | { state: 'unreachable' }
  | { state: 'absent' }
  | { state: 'listed', version: string, downloadUrl: string }

// The copy the last job ran, and the bundled version the app had then. A different bundled version
// means the app was updated since, so the old choice is weighed against the new bundle, not replayed.
export interface LastChosenCopy {
  version: string
  bundledVersion: string | null
}

export interface CopiesAtHand {
  bundledVersion: string | null
  storedVersions: string[]
  lastChosen: LastChosenCopy | null
}

export type CopyChoice =
  | { source: 'bundled', version: string }
  | { source: 'stored', version: string }
  | { source: 'download', version: string, downloadUrl: string }
  | { source: 'none' }

export type PresentCopy = Extract<CopyChoice, { source: 'bundled' | 'stored' }>
export type ExistingCopy = PresentCopy | { source: 'none' }

const NO_COPY: ExistingCopy = { source: 'none' }

export function chooseAdapterCopy(listing: AdapterListing, atHand: CopiesAtHand): CopyChoice {
  if (listing.state !== 'listed') return existingCopy(atHand)

  return copyAtHand(listing.version, atHand) ?? { source: 'download', version: listing.version, downloadUrl: listing.downloadUrl }
}

// The copy used when the list gives no usable answer: it is unreachable, it no longer lists the
// adapter, or the listed copy could not be downloaded.
export function existingCopy(atHand: CopiesAtHand): ExistingCopy {
  const replayed = replayedLastChoice(atHand)
  if (replayed) return replayed
  const newestFirst = [atHand.bundledVersion, ...fallbackVersions(atHand)]
    .map((version) => (version === null ? null : copyAtHand(version, atHand)))
    .filter((choice): choice is PresentCopy => choice !== null)
    .sort(newerFirst)

  return newestFirst[0] ?? NO_COPY
}

// With a note of the last choice, only that copy competes with the bundled one: another stored copy
// may be a version the list has since pulled. With no note (a fresh store, or one lost), every stored
// copy competes, so a working adapter is never dropped for an older bundled one or for none.
function fallbackVersions(atHand: CopiesAtHand): string[] {
  return atHand.lastChosen ? [atHand.lastChosen.version] : atHand.storedVersions
}

function newerFirst(leftCopy: PresentCopy, rightCopy: PresentCopy): number {
  return compareSemanticVersions(rightCopy.version, leftCopy.version)
}

function replayedLastChoice(atHand: CopiesAtHand): PresentCopy | null {
  const lastChosen = atHand.lastChosen
  if (!lastChosen || lastChosen.bundledVersion !== atHand.bundledVersion) return null

  return copyAtHand(lastChosen.version, atHand)
}

function copyAtHand(version: string, atHand: CopiesAtHand): PresentCopy | null {
  if (version === atHand.bundledVersion) return { source: 'bundled', version }

  return atHand.storedVersions.includes(version) ? { source: 'stored', version } : null
}
