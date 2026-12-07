// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The org list carries plugins the org accepted from third parties (atoms submitted by pull request).
// Its signature proves the org CURATED those entries, not that the org published them, so the list's
// tier must not reach them. Each such entry declares its own publisher fingerprint and earns the
// community tier through the same discovery rule a third-party list does: that exact key, found under
// the account that ships the package. An entry whose key is not found reads 'unknown', never the org's
// tier, and its badge names nobody.
import type { FetchedRegistry, MergedCollection, MergedEntry, SignatureCheck } from '../model'
import { isDeclaredFingerprint } from '../../publisher/key-lookup'
import type { PublisherKeyLookup } from '../../publisher/key-lookup'
import { provenanceOfEntry } from './publishing-repo'
import type { PublisherProvenance } from './publishing-repo'

type Listing = MergedEntry | MergedCollection

interface KeyClaim {
  provenance: PublisherProvenance
  fingerprint: string
}

type Attribution = { kind: 'list-tier' } | { kind: 'unproven' } | { kind: 'own-key', claim: KeyClaim }

export interface AttributedCatalog {
  entries: MergedEntry[]
  collections: MergedCollection[]
}

const LIST_TIER: Attribution = { kind: 'list-tier' }
const UNPROVEN: Attribution = { kind: 'unproven' }

// One lookup per account and key, however many plugins share them: a publisher with several plugins
// would otherwise cost a key fetch per plugin on every catalog load.
export async function attributedCatalog(
  catalog: AttributedCatalog,
  fetched: FetchedRegistry[],
  publisherKeyOf: PublisherKeyLookup,
  log: (message: string) => void,
): Promise<AttributedCatalog> {
  const entryAttributions = catalog.entries.map((entry) => attributionOf(entry, listSignatureOf(entry, fetched)))
  const collectionAttributions = catalog.collections.map((collection) => attributionOf(collection, listSignatureOf(collection, fetched)))
  const provenClaims = await provenKeyClaims([...entryAttributions, ...collectionAttributions], publisherKeyOf, log)

  return {
    entries: catalog.entries.map((entry, position) => attributed(entry, entryAttributions[position], provenClaims)),
    collections: catalog.collections.map((collection, position) => attributed(collection, collectionAttributions[position], provenClaims)),
  }
}

function listSignatureOf(listing: Listing, fetched: FetchedRegistry[]): SignatureCheck {
  const carryingList = fetched.find((registry) => registry.ref.url === listing.registry_url)

  return carryingList?.signature ?? { proof: 'unsigned' }
}

// Only a listing inside a PROVED list whose declared key differs from the key that signed the list is
// someone else's package. An unsigned or failed list already reads unknown or failed, and a listing
// that names no real key (PLACEHOLDER) has no other publisher to check.
function attributionOf(listing: Listing, listSignature: SignatureCheck): Attribution {
  const declaredPublisher = listing.publisher
  if (listSignature.proof !== 'signed' || listing.trust === 'any') return LIST_TIER
  if (!isDeclaredFingerprint(declaredPublisher)) return LIST_TIER
  if (declaredPublisher.toLowerCase() === listSignature.fingerprint.toLowerCase()) return LIST_TIER
  const provenance = provenanceOfEntry(listing)
  if (!provenance) return UNPROVEN

  return { kind: 'own-key', claim: { provenance, fingerprint: declaredPublisher } }
}

function claimId(claim: KeyClaim): string {
  return `${claim.provenance.account.toLowerCase()}:${claim.fingerprint.toLowerCase()}`
}

function uniqueClaims(attributions: Attribution[]): KeyClaim[] {
  const claims = attributions.flatMap((attribution) => (attribution.kind === 'own-key' ? [attribution.claim] : []))

  return [...new Map(claims.map((claim) => [claimId(claim), claim])).values()]
}

async function provenKeyClaims(attributions: Attribution[], publisherKeyOf: PublisherKeyLookup, log: (message: string) => void): Promise<Set<string>> {
  const claims = uniqueClaims(attributions)
  const published = await Promise.all(claims.map((claim) => isKeyPublished(claim, publisherKeyOf, log)))

  return new Set(claims.flatMap((claim, position) => (published[position] ? [claimId(claim)] : [])))
}

async function isKeyPublished(claim: KeyClaim, publisherKeyOf: PublisherKeyLookup, log: (message: string) => void): Promise<boolean> {
  try {
    return (await publisherKeyOf(claim.provenance, claim.fingerprint)) !== null
  } catch (error) {
    log(`publisher key lookup failed for ${claim.provenance.account} ${claim.fingerprint}: ${(error as Error).message}`)

    return false
  }
}

function attributed<Attributed extends Listing>(listing: Attributed, attribution: Attribution, provenClaims: Set<string>): Attributed {
  if (attribution.kind === 'list-tier') return listing
  if (attribution.kind === 'unproven' || !provenClaims.has(claimId(attribution.claim))) return { ...listing, trust: 'unknown', signer: null }

  return { ...listing, trust: 'community', signer: attribution.claim.provenance.account }
}
