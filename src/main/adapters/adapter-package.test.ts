// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { beforeAll, describe, expect, it } from 'vitest'
import AdmZip from 'adm-zip'
import { PACKAGE_REFUSED_PREFIX } from '../store/package-refused'
import { openAdapterPackage } from './adapter-package'
import { signedAdapterPackage, throwawayKey, withClientByteFlipped, type ThrowawayKey } from './adapter-package.test.helpers'

const CHOSEN = { id: 'acme-printer', version: '1.2.0' }

var orgKey: ThrowawayKey
var strangerKey: ThrowawayKey

beforeAll(async () => {
  orgKey = await throwawayKey('Org')
  strangerKey = await throwawayKey('Stranger')
})

describe('openAdapterPackage, on its signature and files', () => {
  it('opens a package signed by the org key and hands back its client', async () => {
    const archive = await signedAdapterPackage({ ...CHOSEN, clientSource: 'run()' }, orgKey)

    await expect(openAdapterPackage(archive, CHOSEN, orgKey.armoredPublicKey)).resolves.toEqual({ ...CHOSEN, sdkVersion: 1, clientSource: 'run()' })
  })

  it('refuses a package signed by any other key', async () => {
    const archive = await signedAdapterPackage(CHOSEN, strangerKey)

    await expect(openAdapterPackage(archive, CHOSEN, orgKey.armoredPublicKey)).rejects.toThrow('is not signed by the Bespok3d key')
  })

  it('refuses an unsigned package', async () => {
    const archive = await signedAdapterPackage(CHOSEN, null)

    await expect(openAdapterPackage(archive, CHOSEN, orgKey.armoredPublicKey)).rejects.toThrow('carries no signed manifest')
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

describe('openAdapterPackage, on a signed package it cannot use', () => {
  it('refuses a signed package that is not an adapter', async () => {
    const archive = await signedAdapterPackage({ ...CHOSEN, manifestOverrides: { kind: 'plugin' } }, orgKey)

    await expect(openAdapterPackage(archive, CHOSEN, orgKey.armoredPublicKey)).rejects.toThrow('package is not an adapter')
  })

  it('refuses a signed package of another version than the one chosen', async () => {
    const archive = await signedAdapterPackage({ ...CHOSEN, version: '1.1.0' }, orgKey)

    await expect(openAdapterPackage(archive, CHOSEN, orgKey.armoredPublicKey)).rejects.toThrow('not the chosen 1.2.0')
  })

  it('refuses an adapter needing an SDK this app cannot serve', async () => {
    const archive = await signedAdapterPackage({ ...CHOSEN, manifestOverrides: { sdk_version: 99 } }, orgKey)

    await expect(openAdapterPackage(archive, CHOSEN, orgKey.armoredPublicKey)).rejects.toThrow('needs adapter SDK 99')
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
