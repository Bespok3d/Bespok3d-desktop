// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { createServer, type Server } from 'http'
import type { AddressInfo } from 'net'
import { mkdtempSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import * as openpgp from 'openpgp'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { RegistryRef } from '../registry/model'
import { throwawayKey, type ThrowawayKey } from './adapter-package.test.helpers'
import { fetchSimulatedList, simulatedList, simulatedPlaces } from './simulated-list'

var runKey: ThrowawayKey
var strangerKey: ThrowawayKey
var server: Server
var baseUrl: string
var servedFiles: Map<string, string>

vi.mock('electron', () => ({ app: { getPath: () => tmpdir(), getVersion: () => '0.7.8' } }))
vi.mock('@electron-toolkit/utils', () => ({ is: { dev: true } }))

const SERVED_LIST = JSON.stringify({ schema_version: 1, name: 'Simulated', publisher: 'SIMULATOR', plugins: [], adapters: [] })

async function detachedSignature(servedBytes: string, signer: ThrowawayKey): Promise<string> {
  const message = await openpgp.createMessage({ binary: new TextEncoder().encode(servedBytes) })

  return openpgp.sign({ message, signingKeys: signer.privateKey, detached: true, format: 'armored' })
}

beforeAll(async () => {
  runKey = await throwawayKey('Simulator run')
  strangerKey = await throwawayKey('Stranger')
  servedFiles = new Map()
  server = createServer((request, response) => {
    const body = servedFiles.get(request.url ?? '')
    response.writeHead(body === undefined ? 404 : 200).end(body ?? '')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(() => {
  server.close()
})

function workDirWithKey(): string {
  const workDir = mkdtempSync(join(tmpdir(), 'b3d-simulator-'))
  writeFileSync(join(workDir, 'run-key.asc'), runKey.armoredPublicKey)

  return workDir
}

function listRefAt(path: string): RegistryRef {
  return { url: `${baseUrl}${path}`, trust: 'project', locked: true, sourceName: 'Adapter simulator' }
}

describe('simulatedList', () => {
  it('stays shut in a normal run or a packaged build', () => {
    const workDir = workDirWithKey()

    expect(simulatedList({}, true)).toBeNull()
    expect(simulatedList({ B3D_SIMULATE_ADAPTERS: baseUrl }, true)).toBeNull()
    expect(simulatedList({ B3D_SIMULATE_ADAPTERS: baseUrl, B3D_SIMULATE_DIR: workDir }, false)).toBeNull()
  })

  it('opens on the simulator list with the run key', () => {
    const workDir = workDirWithKey()

    expect(simulatedList({ B3D_SIMULATE_ADAPTERS: baseUrl, B3D_SIMULATE_DIR: workDir }, true)).toEqual({
      listUrl: `${baseUrl}/index.json`,
      workDir,
      runKey: runKey.armoredPublicKey,
    })
  })

  it('refuses to start when the simulator left no run key', () => {
    const workDir = mkdtempSync(join(tmpdir(), 'b3d-simulator-'))

    expect(() => simulatedList({ B3D_SIMULATE_ADAPTERS: baseUrl, B3D_SIMULATE_DIR: workDir }, true)).toThrow('run key')
  })
})

describe('simulatedPlaces', () => {
  it('keeps the store and the bundled copies inside the run folder and trusts only the run key', () => {
    const places = simulatedPlaces({ listUrl: `${baseUrl}/index.json`, workDir: '/run', runKey: 'KEY' }, '0.7.8')

    expect(places).toMatchObject({ storeRoot: join('/run', 'store'), registryDir: join('/run', 'no-bundled-adapters'), orgKey: 'KEY' })
    expect(places.sources.officialRefs.map((ref) => ref.url)).toEqual([`${baseUrl}/index.json`])
  })
})

describe('fetchSimulatedList', () => {
  it('proves a list signed by the run key as an official one', async () => {
    servedFiles.set('/signed/index.json', SERVED_LIST)
    servedFiles.set('/signed/index.json.sig', await detachedSignature(SERVED_LIST, runKey))

    const fetched = await fetchSimulatedList(listRefAt('/signed/index.json'), runKey.armoredPublicKey)

    expect(fetched.signature).toMatchObject({ proof: 'signed', tier: 'project' })
    expect(fetched.index.publisher).toBe('SIMULATOR')
  })

  it('does not prove a list signed by another key', async () => {
    servedFiles.set('/forged/index.json', SERVED_LIST)
    servedFiles.set('/forged/index.json.sig', await detachedSignature(SERVED_LIST, strangerKey))

    await expect(fetchSimulatedList(listRefAt('/forged/index.json'), runKey.armoredPublicKey)).resolves.toMatchObject({ signature: { proof: 'failed' } })
  })

  it('fails as a list that cannot be fetched when the simulator serves none', async () => {
    await expect(fetchSimulatedList(listRefAt('/missing/index.json'), runKey.armoredPublicKey)).rejects.toMatchObject({ name: 'RegistryFetchError' })
  })
})
