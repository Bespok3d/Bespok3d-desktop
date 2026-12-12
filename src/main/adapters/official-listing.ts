// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// What the official Bespok3d list says about one adapter. Only the lists compiled into this build are
// asked, and only a list proved by the Bespok3d key counts: an added repo, a sideloaded file or a list
// someone else signed can never offer an adapter. A list that cannot be read or proved makes the whole
// answer "unreachable", so the copy already in use stays in use rather than being swapped on half a view.
// An entry carrying `pulled_reason` is a version its publisher pulled: it is never offered, and its
// text tells the user why.
import { isAdapterSdkSupported } from '@bespok3d/contract/adapter-sdk'
import { compareSemanticVersions } from '@bespok3d/contract'
import type { AppChannel } from '../channel'
import { isRecord } from '../is-record'
import { officialRemoteSources } from '../registry'
import { RegistryFetchError } from '../registry/model'
import type { FetchedRegistry, IndexEntry, RegistryRef } from '../registry/model'
import { needsNewerApp } from '../registry/resolve/app-floor'
import type { AdapterListing } from './copy-choice'

export interface ListingSources {
  officialRefs: RegistryRef[]
  fetchList: (ref: RegistryRef) => Promise<FetchedRegistry>
  runningAppVersion: string
}

interface UsableEntry {
  version: string
  downloadUrl: string
}

const UNREACHABLE: AdapterListing = { state: 'unreachable' }

// The lists compiled into this build for its channel, and nothing the user configured.
export function officialListRefs(channel: AppChannel): RegistryRef[] {
  return officialRemoteSources(channel).map((source) => ({ url: source.url, trust: source.trust, locked: source.locked, sourceName: source.name }))
}

export async function officialAdapterListing(adapterId: string, sources: ListingSources): Promise<AdapterListing> {
  const lists = await provedListsOrNull(sources)
  if (lists.length === 0 || lists.includes(null)) return UNREACHABLE
  const newestFirst = lists
    .flatMap((list) => list?.index.adapters ?? [])
    .flatMap((entry) => usableEntry(entry, adapterId, sources.runningAppVersion))
    .sort((leftEntry, rightEntry) => compareSemanticVersions(rightEntry.version, leftEntry.version))
  const newest = newestFirst[0]

  return newest ? { state: 'listed', version: newest.version, downloadUrl: newest.downloadUrl } : { state: 'absent' }
}

// Every adapter the official lists offer a usable copy of, for the catalogue refresh to pick up one
// this computer has never held. A list that cannot be read or proved offers nothing.
export async function officialAdapterIds(sources: ListingSources): Promise<string[]> {
  const lists = await provedListsOrNull(sources)
  const offeredIds = lists
    .flatMap((list) => list?.index.adapters ?? [])
    .flatMap((entry) => usableAdapterId(entry, sources.runningAppVersion))

  return [...new Set(offeredIds)]
}

function usableAdapterId(entry: unknown, runningAppVersion: string): string[] {
  if (!isRecord(entry) || typeof entry.name !== 'string') return []

  return usableEntry(entry, entry.name, runningAppVersion).length > 0 ? [entry.name] : []
}

// Whether the proved lists still name the adapter in a version nobody pulled, even one this app cannot
// run: such an adapter waits for an app update, it was not pulled.
export async function officialNamesAdapter(adapterId: string, sources: ListingSources): Promise<boolean> {
  const lists = await provedListsOrNull(sources)

  return lists
    .flatMap((list) => list?.index.adapters ?? [])
    .some((entry) => isRecord(entry) && entry.name === adapterId && typeof entry.pulled_reason !== 'string')
}

// Why the publisher pulled one version, when they said: the text a pulled entry carries. A list that
// cannot be read or proved says nothing.
export async function officialPulledReason(adapterId: string, version: string, sources: ListingSources): Promise<string | undefined> {
  const lists = await provedListsOrNull(sources)
  const reasons = lists
    .flatMap((list) => list?.index.adapters ?? [])
    .flatMap((entry) => pulledReasonOf(entry, adapterId, version))

  return reasons[0]
}

function pulledReasonOf(entry: unknown, adapterId: string, version: string): string[] {
  if (!isRecord(entry) || entry.name !== adapterId || entry.version !== version) return []

  return typeof entry.pulled_reason === 'string' ? [entry.pulled_reason] : []
}

function provedListsOrNull(sources: ListingSources): Promise<(FetchedRegistry | null)[]> {
  return Promise.all(sources.officialRefs.map((ref) => provedListOrNull(ref, sources.fetchList)))
}

async function provedListOrNull(ref: RegistryRef, fetchList: ListingSources['fetchList']): Promise<FetchedRegistry | null> {
  const list = await fetchList(ref).catch(nullOnFetchFailure)
  if (!list) return null
  const proof = list.signature

  return proof.proof === 'signed' && proof.tier === 'project' ? list : null
}

// A list that could not be fetched is an answer (unreachable); anything else is a bug and surfaces.
function nullOnFetchFailure(fetchError: unknown): null {
  if (fetchError instanceof RegistryFetchError) return null
  throw fetchError
}

function usableEntry(entry: unknown, adapterId: string, runningAppVersion: string): UsableEntry[] {
  if (!isRecord(entry) || entry.name !== adapterId) return []
  if (typeof entry.version !== 'string' || typeof entry.download_url !== 'string') return []
  if (typeof entry.pulled_reason === 'string') return []
  if (!isAdapterSdkSupported(entry.sdk_version)) return []
  if (needsNewerApp(entry as IndexEntry, runningAppVersion) !== null) return []

  return [{ version: entry.version, downloadUrl: entry.download_url }]
}
