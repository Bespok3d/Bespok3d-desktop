// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Opens one adapter package and proves it before the app runs a line of it. An adapter is code that
// sets a printer up, so the check is stricter than a plugin's and runs on every load, a stored copy
// included: the manifest must be signed by the org key and no other, every member must be in the
// signed files list with its sha256, and the package must be the adapter and version that was chosen.
import { createHash } from 'crypto'
import type AdmZip from 'adm-zip'
import { checkAdapterManifest } from '@bespok3d/contract/adapter-sdk'
import type { AdapterDiscoveryRule, AdapterManifestProblemCode, AdapterMetadata, CheckedAdapterManifest } from '@bespok3d/contract/adapter-sdk'
import type { PackageFileSource } from '../adapter-sandbox/sdk-handlers'
import { isRecord } from '../is-record'
import { fingerprintOfValidSigner, OFFICIAL_LIST_PUBLIC_KEY } from '../registry/resolve/verify'
import { PackageRefusedError } from '../store/package-refused'
import { appRefusalText, type AppRefusalId } from '../store/app-refusals'
import { packageArchive } from '../store/payload-entries'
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
  discovery: readonly AdapterDiscoveryRule[]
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
  fields: Record<string, unknown>
  title: unknown
  fingerprint: unknown
  files: SignedFile[]
}

type ArchiveMembers = Map<string, AdmZip.IZipEntry>

const UNLISTED_BY_DESIGN = new Set(['manifest.json', 'manifest.json.sig'])
const PROOF_MAX_BYTES = 1024 * 1024

// `ownDevBuild` is true only for the copy a dev run of the app built itself into its dev bundle: that
// build leaves its packages unsigned (no developer holds the org key), and the developer trusts what
// they just built. The files are still held to the manifest's hashes.
export async function openAdapterPackage(
  archiveBytes: Buffer,
  expected: AdapterCopyId,
  orgKey: string = OFFICIAL_LIST_PUBLIC_KEY,
  ownDevBuild = false,
): Promise<OpenedAdapter> {
  const members = readableMembers(archiveBytes, expected.id)
  const manifestBytes = await provedManifestBytes(members, expected.id, orgKey, ownDevBuild)
  const manifest = adapterManifest(manifestBytes, expected.id)
  refuseUnlessExpected(manifest, expected)
  refuseUnlistedMembers(manifest, members)
  const listedBytes = listedMemberBytes(manifest, members)
  refuseUnlessFilesMatch(manifest, listedBytes)
  const checked = sdkCheckedManifest(manifest)

  return {
    id: manifest.id,
    version: manifest.version,
    ...adapterDescription(manifest, checked),
    sdkVersion: checked.sdkVersion,
    clientSource: clientSourceOf(manifest.id, checked.client, listedBytes),
    archiveBytes,
    manifestBytes,
    packageFiles: provedPackageFiles(manifestBytes, listedBytes),
  }
}

// The version a package names itself, read before any proof: opening it as that version then proves it.
export function declaredAdapterVersion(archiveBytes: Buffer, adapterId: string): string {
  const manifestBytes = proofMemberBytes(readableMembers(archiveBytes, adapterId), 'manifest.json', adapterId)
  const parsed: unknown = manifestBytes ? parsedJson(manifestBytes) : null
  if (!isRecord(parsed) || typeof parsed.version !== 'string') return refuse('adapter_no_version', { adapter: adapterId })

  return parsed.version
}

function refuse(refusalId: AppRefusalId, params: Readonly<Record<string, string>>): never {
  throw new PackageRefusedError(appRefusalText(refusalId, params))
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
    return refuse('adapter_unreadable_archive', { adapter: adapterId })
  }
}

// Read before any proof exists, so the size the archive declares is capped: adm-zip inflates up to that
// size, and an unproved package must not be able to make the app inflate gigabytes.
function proofMemberBytes(members: ArchiveMembers, memberName: string, adapterId: string): Buffer | undefined {
  const member = members.get(memberName)
  if (!member) return undefined
  if (member.header.size > PROOF_MAX_BYTES) return refuse('adapter_file_too_large', { adapter: adapterId, file: memberName })

  return readInArchive(() => member.getData(), adapterId)
}

async function provedManifestBytes(members: ArchiveMembers, adapterId: string, orgKey: string, ownDevBuild: boolean): Promise<Buffer> {
  const unsignedManifest = ownDevBuild && !members.has('manifest.json.sig') ? proofMemberBytes(members, 'manifest.json', adapterId) : undefined
  if (unsignedManifest) return unsignedManifest

  return signedManifestBytes(members, adapterId, orgKey)
}

// Unsigned is refused here, unlike a plugin: no adapter runs on missing proof. The org key is the only
// anchor, so a key that is not the org's, banned or not, never gets a say.
async function signedManifestBytes(members: ArchiveMembers, adapterId: string, orgKey: string): Promise<Buffer> {
  const manifestBytes = proofMemberBytes(members, 'manifest.json', adapterId)
  const signature = proofMemberBytes(members, 'manifest.json.sig', adapterId)
  if (!manifestBytes || !signature) return refuse('adapter_no_signed_manifest', { adapter: adapterId })
  const signer = await fingerprintOfValidSigner(manifestBytes, signature.toString('utf8'), orgKey)
  if (signer === null) refuse('adapter_not_org_signed', { adapter: adapterId })

  return manifestBytes
}

function adapterManifest(manifestBytes: Buffer, adapterId: string): AdapterManifest {
  const parsed: unknown = parsedJson(manifestBytes)
  if (!isRecord(parsed)) return refuse('adapter_unreadable_manifest', { adapter: adapterId })

  return {
    id: String(parsed.name),
    version: String(parsed.version),
    fields: parsed,
    title: parsed.title,
    fingerprint: parsed.fingerprint,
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
  if (manifest.id !== expected.id) refuse('adapter_other_adapter', { adapter: expected.id, other: manifest.id })
  if (manifest.version !== expected.version) refuse('adapter_other_version', { adapter: expected.id, version: manifest.version, chosen: expected.version })
}

function sha256Hex(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex')
}

function refuseUnlistedMembers(manifest: AdapterManifest, members: ArchiveMembers): void {
  const listedPaths = new Set(manifest.files.map((file) => file.path))
  const unlisted = [...members.keys()].find((path) => !UNLISTED_BY_DESIGN.has(path) && !listedPaths.has(path))
  if (unlisted !== undefined) refuse('adapter_unlisted_file', { adapter: manifest.id, file: unlisted })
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
  if (mismatched !== undefined) refuse('adapter_file_mismatch', { adapter: manifest.id, file: mismatched[0] })
}

function isMemberWithHash(members: Map<string, Buffer>, path: string, sha256: string): boolean {
  const bytes = members.get(path)

  return bytes !== undefined && sha256Hex(bytes) === sha256
}

const MANIFEST_PROBLEM_REFUSALS: Readonly<Record<AdapterManifestProblemCode, AppRefusalId>> = {
  unreadable_manifest: 'adapter_unreadable_manifest',
  not_an_adapter: 'adapter_not_an_adapter',
  no_client: 'adapter_no_client',
  unreadable_sdk: 'adapter_unreadable_sdk',
  unsupported_sdk: 'adapter_unsupported_sdk',
  unreadable_discovery: 'adapter_unreadable_discovery',
  no_description: 'adapter_no_description',
  unserved_step: 'adapter_unserved_step',
}

// The rules the adapters repo also checks on every pull request come from the SDK, so both agree.
function sdkCheckedManifest(manifest: AdapterManifest): CheckedAdapterManifest {
  const check = checkAdapterManifest(manifest.fields)
  if ('problem' in check) return refuse(MANIFEST_PROBLEM_REFUSALS[check.code], { ...check.params, adapter: manifest.id })

  return check.checked
}

function clientSourceOf(adapterId: string, clientPath: string, members: Map<string, Buffer>): string {
  const clientBytes = members.get(clientPath)
  if (!clientBytes) return refuse('adapter_no_client', { adapter: adapterId })

  return clientBytes.toString('utf8')
}

function adapterDescription(manifest: AdapterManifest, checked: CheckedAdapterManifest): AdapterDescription {
  if (typeof manifest.title !== 'string' || typeof manifest.fingerprint !== 'string') return refuse('adapter_no_title', { adapter: manifest.id })

  return { title: manifest.title, fingerprint: manifest.fingerprint, metadata: checked.metadata, discovery: checked.discovery }
}
