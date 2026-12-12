// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// `npm run dev:simulate`: the dev app, reading its official adapter list from a local simulator the
// developer drives from a page in the browser. Each button is a publishing event (a new adapter, an
// update, a pulled version, a pulled adapter); the app reads the result through its real code, from
// the list proof to the package check, so what shows on its screens is what a release would do.
//
// The run starts from no adapter at all: the app's adapter store and bundled copies point at a
// throwaway folder, which is removed when the app quits. B3D_HEADLESS=1 skips opening the page.
import { execFile, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { allVariantPackages, makeRunKey } from './adapter-simulator/packages.mjs'
import { startSimulator } from './adapter-simulator/server.mjs'
import { U1_ID } from './adapter-simulator/world.mjs'

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const PACKED_DIR = join(REPO_ROOT, 'dist', 'plugins')
const PACKED_LIST = join(PACKED_DIR, 'index.json')
const PACKING_NEEDED = 'pack-plugins.sh needs the sibling adapters repo'
const STOP_SIGNALS = ['SIGINT', 'SIGTERM']

function packedU1() {
  if (!existsSync(PACKED_LIST)) throw new Error(`No ${PACKED_LIST}: ${PACKING_NEEDED}`)
  const packedList = JSON.parse(readFileSync(PACKED_LIST, 'utf8'))
  const u1Entry = (packedList.adapters ?? []).find((entry) => entry.name === U1_ID)
  if (!u1Entry) throw new Error(`No ${U1_ID} adapter in ${PACKED_LIST}: ${PACKING_NEEDED}`)

  return { u1Entry, u1PackageBytes: readFileSync(join(PACKED_DIR, u1Entry.download_url)) }
}

function launchDevApp(baseUrl, workDir) {
  const environment = { ...process.env, B3D_SIMULATE_ADAPTERS: baseUrl, B3D_SIMULATE_DIR: workDir }

  return spawn('npx', ['electron-vite', 'dev'], { cwd: REPO_ROOT, env: environment, stdio: 'inherit' })
}

function openControlPage(pageUrl) {
  if (process.env.B3D_HEADLESS === '1') return
  execFile('open', [pageUrl], (openError) => openError && console.log(`[adapter simulator] open ${pageUrl} by hand`))
}

// A stop before the app is up ends the run at once; after, the app gets the signal and the run
// ends when it quits.
function forwardStops(run) {
  STOP_SIGNALS.forEach((signal) => process.on(signal, () => (run.devApp ? run.devApp.kill(signal) : process.exit(1))))
}

// Every way out of the run, a failed start included, takes the throwaway folder with it.
function removeOnExit(workDir) {
  process.on('exit', () => rmSync(workDir, { recursive: true, force: true }))
}

function endRunWith(devApp, server) {
  devApp.on('error', (launchError) => {
    console.error('[adapter simulator] the dev app did not start:', launchError)
    process.exit(1)
  })
  devApp.on('exit', (exitCode, signal) => {
    server.close()
    process.exit(exitCode ?? (signal ? 1 : 0))
  })
}

async function main() {
  const run = { devApp: undefined }
  forwardStops(run)
  const { u1Entry, u1PackageBytes } = packedU1()
  const runKey = await makeRunKey()
  const workDir = mkdtempSync(join(tmpdir(), 'b3d-adapter-simulator-'))
  removeOnExit(workDir)
  writeFileSync(join(workDir, 'run-key.asc'), runKey.publicKey)
  const packages = await allVariantPackages(u1PackageBytes, runKey)
  const { server, simulation } = await startSimulator({ u1Entry, packages, runKey })
  console.log(`[adapter simulator] control page: ${simulation.baseUrl}/`)
  openControlPage(`${simulation.baseUrl}/`)
  run.devApp = launchDevApp(simulation.baseUrl, workDir)
  endRunWith(run.devApp, server)
}

await main()
