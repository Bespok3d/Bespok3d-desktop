// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Builds adapter packages the way b3-builder packs them, signed with a throwaway key: the real org
// key's private half is a CI secret and never comes near this repo.
import { createHash } from 'crypto'
import AdmZip from 'adm-zip'
import * as openpgp from 'openpgp'

export interface ThrowawayKey {
  armoredPublicKey: string
  privateKey: openpgp.PrivateKey
}

export interface AdapterPackageSpec {
  id: string
  version: string
  clientSource?: string
  manifestOverrides?: Record<string, unknown>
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

function adapterManifest(spec: AdapterPackageSpec, clientSource: string): Record<string, unknown> {
  return {
    name: spec.id,
    version: spec.version,
    kind: 'adapter',
    client: CLIENT_PATH,
    sdk_version: 1,
    files: [{ path: CLIENT_PATH, sha256: sha256Hex(clientSource), mode: '644' }],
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
  Object.entries(spec.extraMembers ?? {}).forEach(([path, content]) => archive.addFile(path, Buffer.from(content)))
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
