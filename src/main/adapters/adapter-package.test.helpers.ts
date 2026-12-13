// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Builds adapter packages the way b3-builder packs them, signed with a throwaway key: the real org
// key's private half is a CI secret and never comes near this repo.
import { createHash } from 'crypto'
import AdmZip from 'adm-zip'
import * as openpgp from 'openpgp'
import { adapterMetadataOf } from '@bespok3d/contract/adapter-sdk'
import type { OpenedAdapter } from './adapter-package'
import { provedPackageFiles } from './package-files'

export interface ThrowawayKey {
  armoredPublicKey: string
  privateKey: openpgp.PrivateKey
}

export interface AdapterPackageSpec {
  id: string
  version: string
  clientSource?: string
  manifestOverrides?: Record<string, unknown>
  signedMembers?: Record<string, string>
  extraMembers?: Record<string, string>
}

const CLIENT_PATH = 'files/client.js'
const LOCAL_HEADER_SIGNATURE = 0x04034b50

export async function throwawayKey(name: string): Promise<ThrowawayKey> {
  const generated = await openpgp.generateKey({ userIDs: [{ name, email: 'throwaway@example.invalid' }], format: 'object' })

  return { armoredPublicKey: generated.publicKey.armor(), privateKey: generated.privateKey }
}

function sha256Hex(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

// The `adapter` key of a working package, shaped like the U1's: every job's steps are served.
export function adapterDescriptionKey(): Record<string, unknown> {
  return {
    vendor: 'Acme',
    description: 'An Acme printer',
    restart_seconds: 42,
    defaults: { ssh_user: 'root', ssh_port: 22, ssh_password_hint: 'acme', runtime_user: 'lava' },
    env_vars: [{ name: 'BESPOK3D', value: '/opt/acme/b3d', description: 'Workspace root' }],
    jinni_package: 'bespok3d-jinni-acme',
    jinni_version: '0.4.0',
    workspace_root: '/opt/acme/b3d',
    daemon_log: '/opt/acme/b3d/logs/daemon.log',
    steps: ['preflight', 'verify', 'remove-boot-hook', 'start-daemon', 'remove-files', 'power-cycle'].map((stepId) => ({ id: stepId, label: `Label ${stepId}`, detail: `Detail ${stepId}` })),
    enroll_steps: ['preflight', 'verify'],
    lifecycle: { deactivate: ['remove-boot-hook'], reactivate: ['start-daemon'], remove: ['remove-files'], reboot: ['power-cycle'] },
  }
}

function signedFileEntry([path, content]: [string, string]): Record<string, string> {
  return { path, sha256: sha256Hex(content), mode: '644' }
}

function adapterManifest(spec: AdapterPackageSpec, clientSource: string): Record<string, unknown> {
  const signedFiles: Array<[string, string]> = [[CLIENT_PATH, clientSource], ...Object.entries(spec.signedMembers ?? {})]

  return {
    name: spec.id,
    title: `Title of ${spec.id}`,
    version: spec.version,
    kind: 'adapter',
    client: CLIENT_PATH,
    sdk_version: 1,
    fingerprint: `fingerprint-of-${spec.id}-${spec.version}`,
    adapter: adapterDescriptionKey(),
    files: signedFiles.map(signedFileEntry),
    ...spec.manifestOverrides,
  }
}

async function detachedSignature(manifestBytes: Buffer, signer: ThrowawayKey): Promise<string> {
  const message = await openpgp.createMessage({ binary: manifestBytes })

  return openpgp.sign({ message, signingKeys: signer.privateKey, detached: true, format: 'armored' })
}

export async function signedAdapterPackage(spec: AdapterPackageSpec, signer: ThrowawayKey | null): Promise<Buffer> {
  const clientSource = spec.clientSource ?? `// client of ${spec.id} ${spec.version}\n`
  const manifestBytes = Buffer.from(JSON.stringify(adapterManifest(spec, clientSource)))
  const archive = new AdmZip()
  archive.addFile('manifest.json', manifestBytes)
  archive.addFile(CLIENT_PATH, Buffer.from(clientSource))
  Object.entries({ ...spec.signedMembers, ...spec.extraMembers }).forEach(([path, content]) => archive.addFile(path, Buffer.from(content)))
  if (signer) archive.addFile('manifest.json.sig', Buffer.from(await detachedSignature(manifestBytes, signer)))

  return archive.toBuffer()
}

const LOCAL_HEADER_SIZE = 30

// Flips the first stored byte of the client member in place, the way disk rot or a careless edit would,
// leaving the zip's own checksum for that member wrong.
export function withClientByteFlipped(archiveBytes: Buffer): Buffer {
  const damaged = Buffer.from(archiveBytes)
  const clientDataOffset = damaged.indexOf(CLIENT_PATH) + CLIENT_PATH.length
  if (damaged.readUInt32LE(clientDataOffset - CLIENT_PATH.length - LOCAL_HEADER_SIZE) !== LOCAL_HEADER_SIGNATURE) throw new Error('the client member is not where a local header puts it')
  damaged[clientDataOffset] = damaged[clientDataOffset] ^ 0xff

  return damaged
}

// An adapter as openAdapterPackage returns it once proved, for code that only reads what was proved:
// building and signing a real package costs a key per test file for nothing those tests look at.
export function openedAdapterFixture(id = 'acme-printer', version = '1.0.0'): OpenedAdapter {
  const metadata = adapterMetadataOf(adapterDescriptionKey())
  if (!metadata) throw new Error('the fixture adapter description no longer reads')
  const clientSource = `// client of ${id} ${version}\n`
  const manifestBytes = Buffer.from(JSON.stringify({ name: id, version, client: CLIENT_PATH, files: [signedFileEntry([CLIENT_PATH, clientSource])] }))

  return {
    id,
    version,
    title: `Title of ${id}`,
    fingerprint: `fingerprint-of-${id}-${version}`,
    metadata,
    discovery: [{ model: 'acme' }],
    sdkVersion: 1,
    clientSource,
    archiveBytes: Buffer.from(`archive of ${id} ${version}`),
    manifestBytes,
    packageFiles: provedPackageFiles(manifestBytes, new Map([[CLIENT_PATH, Buffer.from(clientSource)]])),
  }
}
