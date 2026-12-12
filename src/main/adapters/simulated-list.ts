// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The dev-only door `npm run dev:simulate` opens: the official adapter list is swapped for a local
// simulator that signs its list and packages with a key made for that one run. Everything after the
// fetch is the production path (the proof, the copy choice, the download, the package check), so what
// the simulator shows is what a release does. Packaged builds compile the door out.
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import type { FetchedRegistry, RegistryRef } from '../registry/model'
import { devDoorsCompiledIn } from '../registry/dev-sources'
import { fetchSignatureBeside, httpFailure, httpGet } from '../registry/resolve/request'
import { parseIndex } from '../registry/resolve/served-index'
import { verifyIndexSignature } from '../registry/resolve/verify'
import type { AdapterPlaces } from './index'

export interface SimulatedList {
  listUrl: string
  workDir: string
  runKey: string
}

const RUN_KEY_FILE = 'run-key.asc'
const SIMULATOR_NAME = 'Adapter simulator'

// Both variables come from the simulator script; a run without them, or a packaged build, is a normal run.
export function simulatedList(environment: NodeJS.ProcessEnv = process.env, compiledIn: boolean = devDoorsCompiledIn()): SimulatedList | null {
  const baseUrl = environment.B3D_SIMULATE_ADAPTERS
  const workDir = environment.B3D_SIMULATE_DIR
  if (!compiledIn || !baseUrl || !workDir) return null
  const runKeyPath = join(workDir, RUN_KEY_FILE)
  if (!existsSync(runKeyPath)) throw new Error(`The adapter simulator left no run key at ${runKeyPath}`)

  return { listUrl: `${baseUrl}/index.json`, workDir, runKey: readFileSync(runKeyPath, 'utf8') }
}

// The run's own folders stand in for the adapter store and the bundled copies, so the app starts with
// no adapter at all and everything it shows came from the simulated list.
export function simulatedPlaces(simulated: SimulatedList, runningAppVersion: string): AdapterPlaces {
  const listRef: RegistryRef = { url: simulated.listUrl, trust: 'project', locked: true, sourceName: SIMULATOR_NAME }

  return {
    sources: { officialRefs: [listRef], fetchList: (ref) => fetchSimulatedList(ref, simulated.runKey), runningAppVersion },
    storeRoot: join(simulated.workDir, 'store'),
    registryDir: join(simulated.workDir, 'no-bundled-adapters'),
    orgKey: simulated.runKey,
  }
}

// Never cached: each button on the simulator's page must show on the next read.
export async function fetchSimulatedList(ref: RegistryRef, runKey: string): Promise<FetchedRegistry> {
  const response = await httpGet(ref.url, {})
  if (!response.ok) throw httpFailure(response, SIMULATOR_NAME)
  const servedBytes = await response.text()
  const index = parseIndex(servedBytes)
  const signature = await verifyIndexSignature(servedBytes, await fetchSignatureBeside(ref.url), {
    provenance: null,
    declaredPublisher: index.publisher,
    publisherKeyOf: () => Promise.resolve(null),
    pinnedTrustAnchor: runKey,
  })

  return { ref, index, fromCache: false, signature }
}
