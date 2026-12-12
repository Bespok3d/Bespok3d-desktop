// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Deactivating is the way back to stock, so it must work when the adapter does not. Each case runs
// the deactivate step and checks which copy's client ran it.
import { mkdirSync, mkdtempSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ROOT_PASSWORD_LOGIN } from '../printers/ssh-login.test.helpers'
import { openAdapterPackage } from './adapter-package'
import { openedAdapterFixture, signedAdapterPackage, throwawayKey, type ThrowawayKey } from './adapter-package.test.helpers'
import { AdapterRun, type AdapterRunTarget } from './adapter-run'
import { BROKEN_CLIENT_MARK, fakeSandboxes, resetAdapterRunFakes, stepIdsRun } from './adapter-run.test.helpers'
import { getAdapter, rememberAdapter } from './catalogue'
import type { AdapterListing } from './copy-choice'
import { openEscapeRun, type EscapeDeps } from './escape-run'
import { openChosenAdapter } from './index'
import { saveKeptCopy } from './kept-copy'

var orgKey: ThrowawayKey
var strangerKey: ThrowawayKey
var workspace: string
var published: Map<string, Buffer>

vi.mock('electron', () => ({ app: { getPath: () => tmpdir(), getVersion: () => '0.7.8' } }))
vi.mock('@electron-toolkit/utils', () => ({ is: { dev: true } }))
vi.mock('../adapter-sandbox', () => import('./adapter-run.test.helpers'))
vi.mock('../ssh', () => import('./adapter-run.test.helpers'))
vi.mock('../store/system-package', () => ({ openSystemPackage: () => Promise.reject(new Error('not in this test')) }))

const ADAPTER = 'acme-printer'
const PRINTER = 'p-1733000000000'
const TARGET: AdapterRunTarget = { ctx: { printerId: PRINTER, ip: '192.168.1.40' }, login: ROOT_PASSWORD_LOGIN }
const FLOOR_VERSION = '0.9.0'
const KEPT_VERSION = '1.0.0'

beforeAll(async () => {
  orgKey = await throwawayKey('Org')
  strangerKey = await throwawayKey('Stranger')
})

beforeEach(() => {
  resetAdapterRunFakes()
  workspace = mkdtempSync(join(tmpdir(), 'b3d-escape-'))
  mkdirSync(join(workspace, 'bundle'))
  published = new Map()
})

function packageOf(version: string, clientSource?: string, signer: ThrowawayKey = orgKey): Promise<Buffer> {
  return signedAdapterPackage({ id: ADAPTER, version, clientSource }, signer)
}

async function bundleFloor(): Promise<void> {
  const archiveName = `${ADAPTER}-${FLOOR_VERSION}.b3`
  writeFileSync(join(workspace, 'bundle', archiveName), await packageOf(FLOOR_VERSION))
  writeFileSync(join(workspace, 'bundle', 'index.json'), JSON.stringify({ adapters: [{ name: ADAPTER, version: FLOOR_VERSION, download_url: archiveName }] }))
}

async function keepCopy(version: string, clientSource?: string): Promise<void> {
  const archiveBytes = await packageOf(version, clientSource)
  saveKeptCopy(join(workspace, 'kept'), PRINTER, await openAdapterPackage(archiveBytes, { id: ADAPTER, version }, orgKey.armoredPublicKey))
}

async function publishBroken(version: string): Promise<AdapterListing> {
  const downloadUrl = `https://example.invalid/${ADAPTER}-${version}.b3`
  published.set(downloadUrl, await packageOf(version, BROKEN_CLIENT_MARK))

  return { state: 'listed', version, downloadUrl }
}

function publishedBytes(downloadUrl: string): Promise<Buffer> {
  const archiveBytes = published.get(downloadUrl)

  return archiveBytes ? Promise.resolve(archiveBytes) : Promise.reject(new Error('offline'))
}

function escapeDeps(listing: AdapterListing): EscapeDeps {
  return {
    keptRoot: join(workspace, 'kept'),
    loadDeps: {
      storeRoot: join(workspace, 'store'),
      registryDir: join(workspace, 'bundle'),
      listing: vi.fn(() => Promise.resolve(listing)),
      download: publishedBytes,
      orgKey: orgKey.armoredPublicKey,
      log: () => undefined,
    },
  }
}

// Runs the deactivate step the way the app does and answers with the version whose client ran it.
async function deactivatedWith(deps: EscapeDeps): Promise<string | undefined> {
  const run = await openEscapeRun(ADAPTER, TARGET, deps)
  await run.runStep('remove-boot-hook')
  run.close()
  expect(stepIdsRun()).toEqual(['remove-boot-hook'])

  return /client of acme-printer (\S+)/.exec(fakeSandboxes.at(-1)?.options.clientSource ?? '')?.[1]
}

describe('deactivating escapes a bad adapter', () => {
  it('current client broken: runs the copy the printer last ran', async () => {
    await bundleFloor()
    await keepCopy(KEPT_VERSION)
    const deps = escapeDeps(await publishBroken('1.2.0'))
    await expect(AdapterRun.open(await openChosenAdapter(ADAPTER, deps.loadDeps), TARGET, deps.keptRoot)).rejects.toThrow('did not start')

    expect(await deactivatedWith(deps)).toBe(KEPT_VERSION)
  })

  it('client pulled: runs the copy the printer last ran without asking the list', async () => {
    await bundleFloor()
    await keepCopy(KEPT_VERSION)
    const deps = escapeDeps({ state: 'absent' })

    expect(await deactivatedWith(deps)).toBe(KEPT_VERSION)
    expect(deps.loadDeps.listing).not.toHaveBeenCalled()
  })

  it('leaves the screens on the copy the app chose', async () => {
    rememberAdapter(openedAdapterFixture(ADAPTER, '2.0.0'))
    await keepCopy(KEPT_VERSION)
    await deactivatedWith(escapeDeps({ state: 'absent' }))

    expect(getAdapter(ADAPTER)?.version).toBe('2.0.0')
  })

  it('no kept copy: runs the floor this build ships', async () => {
    await bundleFloor()

    expect(await deactivatedWith(escapeDeps({ state: 'unreachable' }))).toBe(FLOOR_VERSION)
  })
})

describe('deactivating falls to the floor when the kept copy cannot run', () => {
  it('when the kept copy fails its proof', async () => {
    await bundleFloor()
    mkdirSync(join(workspace, 'kept', PRINTER), { recursive: true })
    writeFileSync(join(workspace, 'kept', PRINTER, `${ADAPTER}.b3`), await packageOf(KEPT_VERSION, undefined, strangerKey))

    expect(await deactivatedWith(escapeDeps({ state: 'unreachable' }))).toBe(FLOOR_VERSION)
  })

  it('when the kept client does not start', async () => {
    await bundleFloor()
    await keepCopy(KEPT_VERSION, BROKEN_CLIENT_MARK)

    expect(await deactivatedWith(escapeDeps({ state: 'unreachable' }))).toBe(FLOOR_VERSION)
  })

  it('says why when no copy can run at all', async () => {
    await keepCopy(KEPT_VERSION, BROKEN_CLIENT_MARK)

    await expect(openEscapeRun(ADAPTER, TARGET, escapeDeps({ state: 'unreachable' }))).rejects.toThrow('did not start')
  })

  it('says there is no copy when the printer never ran one and none is bundled', async () => {
    await expect(openEscapeRun(ADAPTER, TARGET, escapeDeps({ state: 'unreachable' }))).rejects.toThrow('missing from this build')
  })
})
