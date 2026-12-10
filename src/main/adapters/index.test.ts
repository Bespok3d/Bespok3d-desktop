// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { mkdirSync, mkdtempSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import AdmZip from 'adm-zip'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { signedAdapterPackage, throwawayKey, type ThrowawayKey } from './adapter-package.test.helpers'
import { readLastChosen, saveDownloadedCopy, storedVersions, writeLastChosen } from './adapter-store'
import type { AdapterListing } from './copy-choice'
import { openChosenAdapter, type AdapterLoadDeps } from './index'

var orgKey: ThrowawayKey
var strangerKey: ThrowawayKey
var storeRoot: string
var registryDir: string
var published: Map<string, Buffer>

vi.mock('electron', () => ({ app: { getPath: () => tmpdir(), getVersion: () => '0.7.8' } }))
vi.mock('@electron-toolkit/utils', () => ({ is: { dev: true } }))

const ADAPTER = 'acme-printer'
const UNREACHABLE: AdapterListing = { state: 'unreachable' }

function downloadUrlOf(version: string): string {
  return `https://example.invalid/${ADAPTER}-${version}.b3`
}

function listedAt(version: string): AdapterListing {
  return { state: 'listed', version, downloadUrl: downloadUrlOf(version) }
}

beforeAll(async () => {
  orgKey = await throwawayKey('Org')
  strangerKey = await throwawayKey('Stranger')
})

beforeEach(() => {
  const workspace = mkdtempSync(join(tmpdir(), 'b3d-adapters-'))
  storeRoot = join(workspace, 'store')
  registryDir = join(workspace, 'bundle')
  mkdirSync(registryDir)
  published = new Map()
})

async function publish(version: string, signer: ThrowawayKey = orgKey): Promise<void> {
  published.set(downloadUrlOf(version), await signedAdapterPackage({ id: ADAPTER, version }, signer))
}

async function bundle(version: string): Promise<void> {
  const archiveName = `${ADAPTER}-${version}.b3`
  writeFileSync(join(registryDir, archiveName), await signedAdapterPackage({ id: ADAPTER, version }, orgKey))
  writeFileSync(join(registryDir, 'index.json'), JSON.stringify({ adapters: [{ name: ADAPTER, version, download_url: archiveName }] }))
}

async function store(version: string): Promise<void> {
  saveDownloadedCopy(storeRoot, ADAPTER, version, await signedAdapterPackage({ id: ADAPTER, version }, orgKey))
}

function publishedBytes(downloadUrl: string): Promise<Buffer> {
  const archiveBytes = published.get(downloadUrl)

  return archiveBytes ? Promise.resolve(archiveBytes) : Promise.reject(new Error('offline'))
}

function deps(listing: AdapterListing): AdapterLoadDeps {
  return {
    storeRoot,
    registryDir,
    listing: () => Promise.resolve(listing),
    download: publishedBytes,
    orgKey: orgKey.armoredPublicKey,
    log: () => undefined,
  }
}

describe('openChosenAdapter picks the copy', () => {
  it('downloads, proves and stores the listed copy on a fresh install', async () => {
    await publish('1.1.0')

    await expect(openChosenAdapter(ADAPTER, deps(listedAt('1.1.0')))).resolves.toMatchObject({ id: ADAPTER, version: '1.1.0' })
    expect(storedVersions(storeRoot, ADAPTER)).toEqual(['1.1.0'])
    expect(readLastChosen(storeRoot, ADAPTER)).toEqual({ version: '1.1.0', bundledVersion: null })
  })

  it('uses a newer listed copy over the bundled one', async () => {
    await bundle('1.0.0')
    await publish('1.1.0')

    await expect(openChosenAdapter(ADAPTER, deps(listedAt('1.1.0')))).resolves.toMatchObject({ version: '1.1.0' })
  })

  it('uses the bundled copy offline on a fresh install', async () => {
    await bundle('1.0.0')

    await expect(openChosenAdapter(ADAPTER, deps(UNREACHABLE))).resolves.toMatchObject({ version: '1.0.0' })
    expect(readLastChosen(storeRoot, ADAPTER)).toEqual({ version: '1.0.0', bundledVersion: '1.0.0' })
  })

  it('goes back to the latest listed version when the newer one was pulled', async () => {
    await bundle('1.0.0')
    await store('1.1.0')
    writeLastChosen(storeRoot, ADAPTER, { version: '1.1.0', bundledVersion: '1.0.0' })

    await expect(openChosenAdapter(ADAPTER, deps(listedAt('1.0.0')))).resolves.toMatchObject({ version: '1.0.0' })
  })

  it('keeps the copy in use when the whole adapter was pulled from the list', async () => {
    await bundle('1.0.0')
    await store('1.1.0')
    writeLastChosen(storeRoot, ADAPTER, { version: '1.1.0', bundledVersion: '1.0.0' })

    await expect(openChosenAdapter(ADAPTER, deps({ state: 'absent' }))).resolves.toMatchObject({ version: '1.1.0' })
  })

  it('keeps the copy in use when the listed copy cannot be downloaded', async () => {
    await bundle('1.0.0')

    await expect(openChosenAdapter(ADAPTER, deps(listedAt('1.1.0')))).resolves.toMatchObject({ version: '1.0.0' })
  })

})

describe('openChosenAdapter refuses', () => {
  it('refuses a stored copy whose bytes no longer match their signed sha256, with no fallback', async () => {
    await bundle('1.0.0')
    const tampered = new AdmZip(await signedAdapterPackage({ id: ADAPTER, version: '1.1.0' }, orgKey))
    tampered.updateFile('files/client.js', Buffer.from('tampered()'))
    saveDownloadedCopy(storeRoot, ADAPTER, '1.1.0', tampered.toBuffer())
    writeLastChosen(storeRoot, ADAPTER, { version: '1.1.0', bundledVersion: '1.0.0' })

    await expect(openChosenAdapter(ADAPTER, deps(UNREACHABLE))).rejects.toThrow('does not match its signed sha256')
  })

  it('refuses a listed copy signed by another key and does not store it', async () => {
    await bundle('1.0.0')
    await publish('1.1.0', strangerKey)

    await expect(openChosenAdapter(ADAPTER, deps(listedAt('1.1.0')))).rejects.toThrow('is not signed by the Bespok3d key')
    expect(storedVersions(storeRoot, ADAPTER)).toEqual([])
  })

  it('says so when no copy exists at all', async () => {
    await expect(openChosenAdapter(ADAPTER, deps(UNREACHABLE))).rejects.toThrow('No copy of the acme-printer adapter is available')
  })
})
