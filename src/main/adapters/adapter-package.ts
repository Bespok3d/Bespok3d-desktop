// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Opens one adapter package and proves it before the app runs a line of it. An adapter is code that
// sets a printer up, so the check is stricter than a plugin's and runs on every load, a stored copy
// included: the manifest must be signed by the org key and no other, every member must be in the
// signed files list with its sha256, and the package must be the adapter and version that was chosen.
import { createHash } from 'crypto'
import type AdmZip from 'adm-zip'
import { isAdapterSdkSupported } from '@bespok3d/contract/adapter-sdk'
import type { PackageFileSource } from '../adapter-sandbox/sdk-handlers'
import { isRecord } from '../is-record'
import { fingerprintOfValidSigner, OFFICIAL_LIST_PUBLIC_KEY } from '../registry/resolve/verify'
import { PackageRefusedError } from '../store/package-refused'
import { packageArchive, PAYLOAD_PREFIX } from '../store/payload-entries'
import { adapterMetadataOf, unservedStepId } from './adapter-metadata'
import type { AdapterMetadata } from './adapter-metadata'
import { provedPackageFiles } from './package-files'

export interface AdapterCopyId {
  id: string
  version: string
}

// What the package says about itself, all of it covered by the signature.
export interface AdapterDescription {
  title: string
  fingerprint: string
  metadata: AdapterMetadata
}

export interface OpenedAdapter extends AdapterCopyId, AdapterDescription {
  sdkVersion: number
  clientSource: string
  archiveBytes: Buffer
  manifestBytes: Buffer
  packageFiles: PackageFileSource
}

interface SignedFile {
  path: string
  sha256: string
}

interface AdapterManifest extends AdapterCopyId {
  kind: unknown
  client: unknown
  sdkVersion: unknown
  title: unknown
  fingerprint: unknown
  adapter: unknown
  files: SignedFile[]
}

type ArchiveMembers = Map<string, AdmZip.IZipEntry>

const UNLISTED_BY_DESIGN = new Set(['manifest.json', 'manifest.json.sig'])
const PROOF_MAX_BYTES = 1024 * 1024

export async function openAdapterPackage(archiveBytes: Buffer, expected: AdapterCopyId, orgKey: string = OFFICIAL_LIST_PUBLIC_KEY): Promise<OpenedAdapter> {
  const members = readableMembers(archiveBytes, expected.id)
  const manifestBytes = await signedManifestBytes(members, expected.id, orgKey)
  const manifest = adapterManifest(manifestBytes, expected.id)
  refuseUnlessExpected(manifest, expected)
  refuseUnlistedMembers(manifest, members)
  const listedBytes = listedMemberBytes(manifest, members)
  refuseUnlessFilesMatch(manifest, listedBytes)
  const clientSource = clientSourceOf(manifest, listedBytes)
  if (!isAdapterSdkSupported(manifest.sdkVersion)) refuse(expected.id, `needs adapter SDK ${String(manifest.sdkVersion)}, which this app cannot serve`)

  return {
    id: manifest.id,
    version: manifest.version,
    ...adapterDescription(manifest),
    sdkVersion: Number(manifest.sdkVersion),
    clientSource,
    archiveBytes,
    manifestBytes,
    packageFiles: provedPackageFiles(manifestBytes, listedBytes),
  }
}

// The version a package names itself, read before any proof: opening it as that version then proves it.
export function declaredAdapterVersion(archiveBytes: Buffer, adapterId: string): string {
  const manifestBytes = proofMemberBytes(readableMembers(archiveBytes, adapterId), 'manifest.json', adapterId)
  const parsed: unknown = manifestBytes ? parsedJson(manifestBytes) : null
  if (!isRecord(parsed) || typeof parsed.version !== 'string') return refuse(adapterId, 'names no version')

  return parsed.version
}

function refuse(adapterId: string, reason: string): never {
  throw new PackageRefusedError(`the adapter "${adapterId}" ${reason}, so it was not loaded`)
}

function readableMembers(archiveBytes: Buffer, adapterId: string): ArchiveMembers {
  const archive = packageArchive(archiveBytes, adapterId)
  const entries = readInArchive(() => archive.getEntries(), adapterId)

  return new Map(entries.filter((member) => !member.isDirectory).map((member) => [member.entryName, member]))
}

// adm-zip reads lazily: a broken central directory or a member failing its CRC throws on read, not on
// open, and that is a refused package, not a broken app.
function readInArchive<Read>(read: () => Read, adapterId: string): Read {
  try {
    return read()
  } catch {
    return refuse(adapterId, 'is not a readable .b3 archive')
  }
}

// Read before any proof exists, so the size the archive declares is capped: adm-zip inflates up to that
// size, and an unproved package must not be able to make the app inflate gigabytes.
function proofMemberBytes(members: ArchiveMembers, memberName: string, adapterId: string): Buffer | undefined {
  const member = members.get(memberName)
  if (!member) return undefined
  if (member.header.size > PROOF_MAX_BYTES) return refuse(adapterId, `carries a ${memberName} too large to be one`)

  return readInArchive(() => member.getData(), adapterId)
}

// Unsigned is refused here, unlike a plugin: no adapter runs on missing proof. The org key is the only
// anchor, so a key that is not the org's, banned or not, never gets a say.
async function signedManifestBytes(members: ArchiveMembers, adapterId: string, orgKey: string): Promise<Buffer> {
  const manifestBytes = proofMemberBytes(members, 'manifest.json', adapterId)
  const signature = proofMemberBytes(members, 'manifest.json.sig', adapterId)
  if (!manifestBytes || !signature) return refuse(adapterId, 'carries no signed manifest')
  const signer = await fingerprintOfValidSigner(manifestBytes, signature.toString('utf8'), orgKey)
  if (signer === null) refuse(adapterId, 'is not signed by the Bespok3d key')

  return manifestBytes
}

function adapterManifest(manifestBytes: Buffer, adapterId: string): AdapterManifest {
  const parsed: unknown = parsedJson(manifestBytes)
  if (!isRecord(parsed)) return refuse(adapterId, 'has an unreadable manifest')

  return {
    id: String(parsed.name),
    version: String(parsed.version),
    kind: parsed.kind,
    client: parsed.client,
    sdkVersion: parsed.sdk_version,
    title: parsed.title,
    fingerprint: parsed.fingerprint,
    adapter: parsed.adapter,
    files: Array.isArray(parsed.files) ? parsed.files.filter(isSignedFile) : [],
  }
}

function parsedJson(manifestBytes: Buffer): unknown {
  try {
    return JSON.parse(manifestBytes.toString('utf8'))
  } catch {
    return null
  }
}

function isSignedFile(candidate: unknown): candidate is SignedFile {
  return isRecord(candidate) && typeof candidate.path === 'string' && typeof candidate.sha256 === 'string'
}

function refuseUnlessExpected(manifest: AdapterManifest, expected: AdapterCopyId): void {
  if (manifest.kind !== 'adapter') refuse(expected.id, 'package is not an adapter')
  if (manifest.id !== expected.id) refuse(expected.id, `package contains "${manifest.id}" instead`)
  if (manifest.version !== expected.version) refuse(expected.id, `package is version ${manifest.version}, not the chosen ${expected.version}`)
}

function sha256Hex(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex')
}

function refuseUnlistedMembers(manifest: AdapterManifest, members: ArchiveMembers): void {
  const listedPaths = new Set(manifest.files.map((file) => file.path))
  const unlisted = [...members.keys()].find((path) => !UNLISTED_BY_DESIGN.has(path) && !listedPaths.has(path))
  if (unlisted !== undefined) refuse(manifest.id, `carries ${unlisted}, which its signed files list does not name`)
}

// Only after the proof and the files list passed, so nothing unproved is inflated.
function listedMemberBytes(manifest: AdapterManifest, members: ArchiveMembers): Map<string, Buffer> {
  return new Map([...members]
    .filter(([path]) => !UNLISTED_BY_DESIGN.has(path))
    .map(([path, member]) => [path, readInArchive(() => member.getData(), manifest.id)]))
}

function refuseUnlessFilesMatch(manifest: AdapterManifest, members: Map<string, Buffer>): void {
  const listed = new Map(manifest.files.map((file) => [file.path, file.sha256]))
  const mismatched = [...listed].find(([path, sha256]) => !isMemberWithHash(members, path, sha256))
  if (mismatched !== undefined) refuse(manifest.id, `file ${mismatched[0]} does not match its signed sha256`)
}

function isMemberWithHash(members: Map<string, Buffer>, path: string, sha256: string): boolean {
  const bytes = members.get(path)

  return bytes !== undefined && sha256Hex(bytes) === sha256
}

function clientSourceOf(manifest: AdapterManifest, members: Map<string, Buffer>): string {
  const clientPath = typeof manifest.client === 'string' ? manifest.client : ''
  const clientBytes = clientPath.startsWith(PAYLOAD_PREFIX) ? members.get(clientPath) : undefined
  if (!clientBytes) return refuse(manifest.id, 'names no client bundle in its files')

  return clientBytes.toString('utf8')
}

function adapterDescription(manifest: AdapterManifest): AdapterDescription {
  if (typeof manifest.title !== 'string' || typeof manifest.fingerprint !== 'string') return refuse(manifest.id, 'carries no title or fingerprint')
  const metadata = adapterMetadataOf(manifest.adapter)
  if (!metadata) return refuse(manifest.id, 'carries no readable adapter description')
  const unservedId = unservedStepId(metadata)
  if (unservedId !== undefined) refuse(manifest.id, `names a step ${unservedId} its client does not serve`)

  return { title: manifest.title, fingerprint: manifest.fingerprint, metadata }
}
