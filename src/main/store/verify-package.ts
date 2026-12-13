// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Install-time verification of a `.b3` against the trusted anchor set. This is the last point at which
// the app can still say no: past it the bytes are on the printer. Everything upstream (the index, the
// download url, the on-disk cache) is a claim about which bytes to install, and a claim is exactly what
// an attacker gets to make, so the check is over the archive itself and is redone on EVERY install,
// including a cache hit. A buffer that verified yesterday proves nothing about the file on disk today.
//
// Two refusal classes, per the NO-DOWNGRADE policy. An ABSENT signature is not a failure: it is missing
// proof, so the package installs at tier 'unknown'. A signature that is present and does not check out,
// a signed package that does not enumerate its own payload, a manifest naming a different plugin, a
// version below what the index carries, or a package that runs as root behind a listing that says it
// does not are all hard refusals in every mode, with no override.
import { compareSemanticVersions, rootRunsPluginFiles } from '@bespok3d/contract'
import type { MergedEntry, PackageTrust } from '../registry/model'
import { B3ValidationError, parseManifest } from '../registry/local/b3-manifest'
import type { StoredManifest } from '../registry/local/b3-manifest'
import { fingerprintOfValidSigner } from '../registry/resolve/verify'
import { provenanceOfEntry } from '../registry/resolve/publishing-repo'
import { discoverPublisherKeyFromHost, isDeclaredFingerprint } from '../publisher/key-lookup'
import type { PublisherKeyLookup } from '../publisher/key-lookup'
import { TRUSTED_PACKAGE_ANCHORS } from './trust-anchors'
import type { TrustAnchor } from './trust-anchors'
import { PackageRefusedError } from './package-refused'
import { appRefusalText } from './app-refusals'
import { packageArchive } from './payload-entries'

export { PackageRefusedError } from './package-refused'

interface SignedManifest {
  // The exact zip-member bytes, never a re-serialized copy of the parsed object: the signature covers
  // these and a JSON round trip through a formatter would produce different bytes that fail to verify.
  manifestBytes: Buffer
  armoredSignature: string | null
}

function readSignedManifest(archiveBytes: Buffer, pluginId: string): SignedManifest {
  const zip = packageArchive(archiveBytes, pluginId)
  const manifestEntry = zip.getEntry('manifest.json')
  if (!manifestEntry) throw new PackageRefusedError(appRefusalText('no_manifest', { plugin: pluginId }))
  const signatureEntry = zip.getEntry('manifest.json.sig')

  return {
    manifestBytes: manifestEntry.getData(),
    armoredSignature: signatureEntry ? signatureEntry.getData().toString('utf8') : null,
  }
}

// The first anchor whose key issued a valid signature over these exact bytes. Walks the set rather
// than short-circuiting on a claimed issuer, because the issuer named inside a signature is attacker
// controlled and only the key it is checked against decides anything.
async function anchorOfValidSignature(
  manifestBytes: Buffer,
  armoredSignature: string,
  anchors: readonly TrustAnchor[],
): Promise<TrustAnchor | null> {
  const [anchor, ...remainingAnchors] = anchors
  if (!anchor) return null
  const fingerprint = await fingerprintOfValidSigner(manifestBytes, armoredSignature, anchor.armoredKey)
  if (fingerprint) return anchor

  return anchorOfValidSignature(manifestBytes, armoredSignature, remainingAnchors)
}

// Binds the package to the catalog entry the user actually chose. Without this a valid signature is
// not enough: a correctly signed package of a DIFFERENT plugin, or an older signed release of the same
// one, would sail through signature verification and install in place of what was asked for.
function refuseUnlessManifestMatchesEntry(manifest: StoredManifest, entry: MergedEntry): void {
  if (manifest.name !== entry.name) {
    throw new PackageRefusedError(appRefusalText('other_plugin', { plugin: entry.name, other: manifest.name }))
  }
  if (compareSemanticVersions(manifest.version, entry.version) < 0) {
    throw new PackageRefusedError(appRefusalText('older_version', { plugin: entry.name, version: manifest.version, listed: entry.version }))
  }
}

// The store showed this plugin as not running as root because its listing said so, and the user chose
// it on that word. Anyone who hosts a list can write that word, so the package itself is held to it. A
// listing that says nothing is already shown as "may run as root", so only a plain no binds.
function refuseRootHiddenByListing(manifest: StoredManifest, entry: MergedEntry): void {
  if (entry.declares_root !== false || !rootRunsPluginFiles(manifest)) return

  throw new PackageRefusedError(appRefusalText('hidden_root', { plugin: entry.name }))
}

// A signed manifest that enumerates no files signs nothing of substance: the payload would ride along
// uncovered by the signature that makes the package look trustworthy. Presence and non-emptiness only;
// matching the list against the archive's actual members is a separate, stricter enforcement.
function refuseUnlessPayloadIsEnumerated(manifest: StoredManifest, pluginId: string): void {
  const packedFiles = manifest.files
  if (!Array.isArray(packedFiles) || packedFiles.length === 0) {
    throw new PackageRefusedError(appRefusalText('no_signed_files', { plugin: pluginId }))
  }
}

// A manifest that will not parse is the package failing the app's own check, not the machinery
// failing: the parser says what is wrong with it in one line, and this puts the plugin's name in
// front of that line and marks it a refusal, so the store shows a package that will not install
// rather than an error the user is invited to retry. Anything the parser did not raise itself is a
// fault in this app and travels up untouched.
function manifestOrRefusal(manifestBytes: Buffer, pluginId: string): StoredManifest {
  try {
    return parseManifest(manifestBytes.toString('utf8'))
  } catch (unreadable) {
    if (!(unreadable instanceof B3ValidationError)) throw unreadable

    throw new PackageRefusedError(appRefusalText('unreadable_package', { plugin: pluginId, problem: unreadable.message }))
  }
}

// The manifest packed inside these bytes, unverified: what the build itself declares, read before the
// signature is weighed so its floors can refuse it early. A refusal on unverified bytes costs nothing,
// because the full verification still runs on the same bytes before any of them leave for the printer.
export function packageManifest(archiveBytes: Buffer, pluginId: string): StoredManifest {
  return manifestOrRefusal(readSignedManifest(archiveBytes, pluginId).manifestBytes, pluginId)
}

// The trust tier this package earns, or a throw if it must not be installed at all. The anchor set and
// the publisher-key lookup are parameters for the same reason the index verifier's anchor is: the
// org's private key is a CI secret that never comes near this repo, and a lookup that could only run
// against live GitHub would leave the third-party path untestable.
export async function verifiedPackageTrust(
  archiveBytes: Buffer,
  entry: MergedEntry,
  anchors: readonly TrustAnchor[] = TRUSTED_PACKAGE_ANCHORS,
  publisherKeyOf: PublisherKeyLookup = discoverPublisherKeyFromHost,
): Promise<PackageTrust> {
  const { manifestBytes, armoredSignature } = readSignedManifest(archiveBytes, entry.name)
  const manifest = manifestOrRefusal(manifestBytes, entry.name)
  refuseUnlessManifestMatchesEntry(manifest, entry)
  if (!armoredSignature) return unsignedPackageTrust(manifest, entry)
  const tier = await signedManifestTier(manifestBytes, armoredSignature, manifest, entry, anchors, publisherKeyOf)
  if (tier === null) {
    throw new PackageRefusedError(appRefusalText('untrusted_signature', { plugin: entry.name }))
  }
  refuseUnlessPayloadIsEnumerated(manifest, entry.name)
  refuseRootHiddenByListing(manifest, entry)

  return tier
}

// A signed package is held to its root listing only after its signature checks out, so a forged
// signature is reported as forged and not as a listing mismatch.
function unsignedPackageTrust(manifest: StoredManifest, entry: MergedEntry): PackageTrust {
  refuseRootHiddenByListing(manifest, entry)

  return 'unknown'
}

// What the packed manifest's signature proved, or null when it proved nothing. The pinned anchor set
// is walked first (unchanged project-key behavior); only then may a third party speak, through a
// discovered key that is exactly the fingerprint the manifest declares and that actually signed these
// bytes. A discovered proof is the community tier: a verified external publisher receives it, and the
// pinned project key keeps project trust through its anchor.
async function signedManifestTier(
  manifestBytes: Buffer,
  armoredSignature: string,
  manifest: StoredManifest,
  entry: MergedEntry,
  anchors: readonly TrustAnchor[],
  publisherKeyOf: PublisherKeyLookup,
): Promise<PackageTrust | null> {
  const anchor = await anchorOfValidSignature(manifestBytes, armoredSignature, anchors)
  if (anchor) return anchor.tier
  const discoveredKey = await discoveredPublisherKey(manifest, entry, publisherKeyOf)
  if (!discoveredKey) return null
  const proved = await fingerprintOfValidSigner(manifestBytes, armoredSignature, discoveredKey)

  return proved ? 'community' : null
}

// The key of exactly the publisher this manifest declares, found under the account that actually
// shipped the package. A manifest that declares no real fingerprint (the unsigned-build PLACEHOLDER)
// or a package with no readable provenance has no third-party claim to check, and gets neither.
async function discoveredPublisherKey(manifest: StoredManifest, entry: MergedEntry, publisherKeyOf: PublisherKeyLookup): Promise<string | null> {
  const declaredPublisher = manifest.publisher
  const provenance = provenanceOfEntry(entry)
  if (!provenance || !isDeclaredFingerprint(declaredPublisher)) return null

  return publisherKeyOf(provenance, declaredPublisher)
}
