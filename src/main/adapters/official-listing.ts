// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// What the official Bespok3d list says about one adapter. Only the lists compiled into this build are
// asked, and only a list proved by the Bespok3d key counts: an added repo, a sideloaded file or a list
// someone else signed can never offer an adapter. A list that cannot be read or proved makes the whole
// answer "unreachable", so the copy already in use stays in use rather than being swapped on half a view.
import { isAdapterSdkSupported } from '@bespok3d/adapter-sdk'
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
  const lists = await Promise.all(sources.officialRefs.map((ref) => provedListOrNull(ref, sources.fetchList)))
  if (lists.length === 0 || lists.includes(null)) return UNREACHABLE
  const newestFirst = lists
    .flatMap((list) => list?.index.adapters ?? [])
    .flatMap((entry) => usableEntry(entry, adapterId, sources.runningAppVersion))
    .sort((leftEntry, rightEntry) => compareSemanticVersions(rightEntry.version, leftEntry.version))
  const newest = newestFirst[0]

  return newest ? { state: 'listed', version: newest.version, downloadUrl: newest.downloadUrl } : { state: 'absent' }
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
  if (!isAdapterSdkSupported(entry.sdk_version)) return []
  if (needsNewerApp(entry as IndexEntry, runningAppVersion) !== null) return []

  return [{ version: entry.version, downloadUrl: entry.download_url }]
}
