// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Bundles the escape harness the way electron-vite bundles the app: the Electron main and the
// sandbox preload as CommonJS for Node, and the hostile client as one plain script for the page,
// once declaring the SDK this app supports and once a newer one.
import { builtinModules } from 'module'
import { join, resolve } from 'path'
import { fileURLToPath } from 'url'

import { ADAPTER_SDK_VERSION } from '@bespok3d/adapter-sdk'
import { build, type InlineConfig } from 'vite'

export interface HarnessBundles {
  mainPath: string
  preloadPath: string
  clientPath: string
  newerClientPath: string
}

const HARNESS_DIR = fileURLToPath(new URL('.', import.meta.url))
const APP_DIR = resolve(HARNESS_DIR, '../../../..')
const SDK_ENTRY = resolve(APP_DIR, '../lib_bespok3d/ts/adapter-sdk/index.ts')
const NODE_TARGET = 'node22'
const NEWER_SDK_VERSION = ADAPTER_SDK_VERSION + 1
const NODE_EXTERNALS = ['electron', /^electron\/.+/, ...builtinModules.flatMap((name) => [name, `node:${name}`])]

function baseConfig(outDir: string): InlineConfig {
  return {
    configFile: false,
    root: APP_DIR,
    publicDir: false,
    logLevel: 'silent',
    resolve: { alias: { '@bespok3d/adapter-sdk': SDK_ENTRY } },
    build: { outDir, emptyOutDir: false, minify: false, copyPublicDir: false, modulePreload: false, reportCompressedSize: false },
  }
}

function nodeBundleConfig(outDir: string, entry: string, fileName: string): InlineConfig {
  const base = baseConfig(outDir)

  return {
    ...base,
    define: { 'process.env': 'process.env' },
    ssr: { noExternal: true },
    build: {
      ...base.build,
      ssr: true,
      target: NODE_TARGET,
      lib: { entry, formats: ['cjs'] },
      // An SSR build names its entry [name].js and ignores lib.fileName; only the output option renames it.
      rollupOptions: { external: NODE_EXTERNALS, output: { entryFileNames: fileName } },
    },
  }
}

function clientBundleConfig(outDir: string, sdkVersion: number, fileName: string): InlineConfig {
  const base = baseConfig(outDir)

  return {
    ...base,
    define: { FIXTURE_SDK_VERSION: String(sdkVersion) },
    build: {
      ...base.build,
      lib: { entry: join(HARNESS_DIR, 'fixture-client.ts'), formats: ['iife'], name: 'fixtureClient', fileName: () => fileName },
      // Tree-shaking deletes the hostile spin loop as side-effect free; the fixture must run as written.
      rollupOptions: { treeshake: false },
    },
  }
}

export async function buildHarness(outDir: string): Promise<HarnessBundles> {
  const bundles: HarnessBundles = {
    mainPath: join(outDir, 'harness-main.cjs'),
    preloadPath: join(outDir, 'adapter-sandbox-preload.cjs'),
    clientPath: join(outDir, 'client.js'),
    newerClientPath: join(outDir, 'newer-client.js'),
  }
  await build(nodeBundleConfig(outDir, join(HARNESS_DIR, 'harness-main.ts'), 'harness-main.cjs'))
  await build(nodeBundleConfig(outDir, resolve(APP_DIR, 'src/preload/adapter-sandbox.ts'), 'adapter-sandbox-preload.cjs'))
  await build(clientBundleConfig(outDir, ADAPTER_SDK_VERSION, 'client.js'))
  await build(clientBundleConfig(outDir, NEWER_SDK_VERSION, 'newer-client.js'))

  return bundles
}
