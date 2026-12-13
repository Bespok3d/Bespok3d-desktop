// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { beforeAll, describe, expect, it } from 'vitest'
import AdmZip from 'adm-zip'
import { ADAPTER_PAYLOAD_PREFIX } from '@bespok3d/contract/adapter-sdk'
import { appRefusalOf, type AppRefusal } from '../store/app-refusals'
import { PACKAGE_REFUSED_PREFIX } from '../store/package-refused'
import { PAYLOAD_PREFIX } from '../store/payload-entries'
import { openAdapterPackage } from './adapter-package'
import { adapterDescriptionKey, signedAdapterPackage, throwawayKey, withClientByteFlipped, type ThrowawayKey } from './adapter-package.test.helpers'

const CHOSEN = { id: 'acme-printer', version: '1.2.0' }

var orgKey: ThrowawayKey
var strangerKey: ThrowawayKey

beforeAll(async () => {
  orgKey = await throwawayKey('Org')
  strangerKey = await throwawayKey('Stranger')
})

async function refusalOfOpening(archive: Buffer): Promise<AppRefusal | null> {
  const failure: unknown = await openAdapterPackage(archive, CHOSEN, orgKey.armoredPublicKey).then(
    () => null,
    (error: unknown) => error,
  )
  if (!(failure instanceof Error)) throw new Error('the adapter package opened instead of being refused')

  return appRefusalOf(failure.message.slice(PACKAGE_REFUSED_PREFIX.length))
}

describe('openAdapterPackage, on its signature and files', () => {
  it('opens a package signed by the org key and hands back its client and description', async () => {
    const archive = await signedAdapterPackage({ ...CHOSEN, clientSource: 'run()' }, orgKey)

    const opened = await openAdapterPackage(archive, CHOSEN, orgKey.armoredPublicKey)

    expect(opened).toMatchObject({ ...CHOSEN, sdkVersion: 1, clientSource: 'run()', title: 'Title of acme-printer', fingerprint: 'fingerprint-of-acme-printer-1.2.0' })
    expect(opened.metadata).toMatchObject({ vendor: 'Acme', workspaceRoot: '/opt/acme/b3d', enrollSteps: ['preflight', 'verify'] })
    expect(opened.archiveBytes).toBe(archive)
    expect(JSON.parse(opened.manifestBytes.toString('utf8'))).toMatchObject({ name: 'acme-printer' })
  })

  it('refuses a package signed by any other key', async () => {
    const archive = await signedAdapterPackage(CHOSEN, strangerKey)

    await expect(openAdapterPackage(archive, CHOSEN, orgKey.armoredPublicKey)).rejects.toThrow('is not signed by the Bespok3d key')
  })

  it('refuses an unsigned package', async () => {
    const archive = await signedAdapterPackage(CHOSEN, null)

    await expect(openAdapterPackage(archive, CHOSEN, orgKey.armoredPublicKey)).rejects.toThrow('carries no signed manifest')
  })

  it('opens an unsigned package the dev app built itself into its dev bundle', async () => {
    const archive = await signedAdapterPackage(CHOSEN, null)

    expect((await openAdapterPackage(archive, CHOSEN, orgKey.armoredPublicKey, true)).version).toBe(CHOSEN.version)
  })

  it('still holds a dev app build to its file hashes', async () => {
    const archive = new AdmZip(await signedAdapterPackage(CHOSEN, null))
    archive.updateFile('files/client.js', Buffer.from('tampered()'))

    await expect(openAdapterPackage(archive.toBuffer(), CHOSEN, orgKey.armoredPublicKey, true)).rejects.toThrow('does not match its signed sha256')
  })

  it('still refuses a signature by another key on a dev app build', async () => {
    const archive = await signedAdapterPackage(CHOSEN, strangerKey)

    await expect(openAdapterPackage(archive, CHOSEN, orgKey.armoredPublicKey, true)).rejects.toThrow('is not signed by the Bespok3d key')
  })

  it('refuses a package whose client does not match its signed sha256', async () => {
    const archive = new AdmZip(await signedAdapterPackage(CHOSEN, orgKey))
    archive.updateFile('files/client.js', Buffer.from('tampered()'))

    await expect(openAdapterPackage(archive.toBuffer(), CHOSEN, orgKey.armoredPublicKey)).rejects.toThrow('does not match its signed sha256')
  })

  it('refuses a package carrying a member its signed list does not name', async () => {
    const archive = await signedAdapterPackage({ ...CHOSEN, extraMembers: { 'files/extra.js': 'x' } }, orgKey)

    await expect(openAdapterPackage(archive, CHOSEN, orgKey.armoredPublicKey)).rejects.toThrow('which its signed files list does not name')
  })
})

describe('openAdapterPackage, on a broken adapter description', () => {
  it.each([
    ['an SDK this app cannot serve', { sdk_version: 99 }, { id: 'adapter_unsupported_sdk', params: { adapter: 'acme-printer', sdk: '99' } }],
    ['no SDK version', { sdk_version: undefined }, { id: 'adapter_unreadable_sdk', params: { adapter: 'acme-printer' } }],
    ['an unreadable discovery list', { discovery: { vendor: 'acme' } }, { id: 'adapter_unreadable_discovery', params: { adapter: 'acme-printer' } }],
    ['a plugin package', { kind: 'plugin' }, { id: 'adapter_not_an_adapter', params: { adapter: 'acme-printer' } }],
    ['a client bundle outside its files', { client: 'client.js' }, { id: 'adapter_no_client', params: { adapter: 'acme-printer' } }],
  ])('refuses %s with its own refusal, so the window says it in the user language', async (_case, manifestOverrides, refusal) => {
    const archive = await signedAdapterPackage({ ...CHOSEN, manifestOverrides }, orgKey)

    await expect(refusalOfOpening(archive)).resolves.toEqual(refusal)
  })

  it('names the step its client does not serve in its own refusal', async () => {
    const lifecycle = { deactivate: ['wipe-printer'], reactivate: [], remove: [], reboot: [] }
    const archive = await signedAdapterPackage({ ...CHOSEN, manifestOverrides: { adapter: { ...adapterDescriptionKey(), lifecycle } } }, orgKey)

    await expect(refusalOfOpening(archive)).resolves.toEqual({ id: 'adapter_unserved_step', params: { adapter: 'acme-printer', step: 'wipe-printer' } })
  })
})

describe('openAdapterPackage, on a signed package it cannot use', () => {
  it('refuses a signed package of another version than the one chosen', async () => {
    const archive = await signedAdapterPackage({ ...CHOSEN, version: '1.1.0' }, orgKey)

    await expect(openAdapterPackage(archive, CHOSEN, orgKey.armoredPublicKey)).rejects.toThrow('not the chosen 1.2.0')
  })

  it('names a package of another adapter as such, before anything else wrong with it', async () => {
    const archive = await signedAdapterPackage({ ...CHOSEN, id: 'other-printer', manifestOverrides: { sdk_version: 99 } }, orgKey)

    await expect(openAdapterPackage(archive, CHOSEN, orgKey.armoredPublicKey)).rejects.toThrow('package contains "other-printer" instead')
  })

  it('reads the payload from the same folder the SDK checks the client bundle under', () => {
    expect(PAYLOAD_PREFIX).toBe(ADAPTER_PAYLOAD_PREFIX)
  })

  it('refuses bytes that are not a package', async () => {
    await expect(openAdapterPackage(Buffer.from('<html>'), CHOSEN, orgKey.armoredPublicKey)).rejects.toThrow('not a readable .b3 archive')
  })

  it('refuses a package whose member fails its zip checksum, as a refusal and not a crash', async () => {
    const archive = withClientByteFlipped(await signedAdapterPackage(CHOSEN, orgKey))

    await expect(openAdapterPackage(archive, CHOSEN, orgKey.armoredPublicKey)).rejects.toThrow(`${PACKAGE_REFUSED_PREFIX}the adapter "acme-printer" is not a readable .b3 archive`)
  })

  it('refuses a manifest too large to be one before inflating it', async () => {
    const archive = await signedAdapterPackage({ ...CHOSEN, manifestOverrides: { padding: ' '.repeat(2 * 1024 * 1024) } }, orgKey)

    await expect(openAdapterPackage(archive, CHOSEN, orgKey.armoredPublicKey)).rejects.toThrow('carries a manifest.json too large to be one')
  })
})

describe('openAdapterPackage, on the files it serves its client', () => {
  const JINNI_MEMBERS = { 'files/jinni/b.py': 'b', 'files/jinni/a/inner.py': 'inner', 'files/jinnix.py': 'not under jinni' }

  it('reads a member and the manifest by their package path', async () => {
    const archive = await signedAdapterPackage({ ...CHOSEN, signedMembers: JINNI_MEMBERS }, orgKey)
    const { packageFiles, manifestBytes } = await openAdapterPackage(archive, CHOSEN, orgKey.armoredPublicKey)

    expect(Buffer.from(await packageFiles.read('files/jinni/a/inner.py')).toString('utf8')).toBe('inner')
    expect(Buffer.from(await packageFiles.read('manifest.json'))).toEqual(manifestBytes)
  })

  it('refuses to read a path the package does not carry', async () => {
    const { packageFiles } = await openAdapterPackage(await signedAdapterPackage(CHOSEN, orgKey), CHOSEN, orgKey.armoredPublicKey)

    await expect(packageFiles.read('files/missing.py')).rejects.toThrow('has no file files/missing.py')
  })

  it('lists every file under a directory, recursively and sorted, and nothing beside it', async () => {
    const archive = await signedAdapterPackage({ ...CHOSEN, signedMembers: JINNI_MEMBERS }, orgKey)
    const { packageFiles } = await openAdapterPackage(archive, CHOSEN, orgKey.armoredPublicKey)

    await expect(packageFiles.list('files/jinni')).resolves.toEqual(['files/jinni/a/inner.py', 'files/jinni/b.py'])
    await expect(packageFiles.list('files/jinni/')).resolves.toEqual(['files/jinni/a/inner.py', 'files/jinni/b.py'])
  })

  it('lists the whole package from its root', async () => {
    const { packageFiles } = await openAdapterPackage(await signedAdapterPackage(CHOSEN, orgKey), CHOSEN, orgKey.armoredPublicKey)

    await expect(packageFiles.list('')).resolves.toEqual(['files/client.js', 'manifest.json'])
  })
})

describe('openAdapterPackage, on the description it must carry', () => {
  it.each(['title', 'fingerprint'])('refuses a package with no %s', async (missingField) => {
    const archive = await signedAdapterPackage({ ...CHOSEN, manifestOverrides: { [missingField]: undefined } }, orgKey)

    await expect(openAdapterPackage(archive, CHOSEN, orgKey.armoredPublicKey)).rejects.toThrow('carries no title or fingerprint')
  })

  it('refuses a package whose adapter description is unreadable', async () => {
    const archive = await signedAdapterPackage({ ...CHOSEN, manifestOverrides: { adapter: { ...adapterDescriptionKey(), defaults: null } } }, orgKey)

    await expect(openAdapterPackage(archive, CHOSEN, orgKey.armoredPublicKey)).rejects.toThrow('carries no readable adapter description')
  })

  it('hands back the discovery rules the manifest carries', async () => {
    const discovery = [{ model: 'acme' }]
    const archive = await signedAdapterPackage({ ...CHOSEN, manifestOverrides: { discovery } }, orgKey)

    const opened = await openAdapterPackage(archive, CHOSEN, orgKey.armoredPublicKey)

    expect(opened.discovery).toEqual(discovery)
  })
})
