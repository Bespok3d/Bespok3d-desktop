// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { createRequire } from 'node:module'
import { resolve } from 'path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import { channelFor, versionForChannel, versionLabelError } from './scripts/channels.mjs'

const require = createRequire(import.meta.url)
const { version: packageVersion } = require('./package.json')
const buildFlavor = process.env.B3D_CHANNEL ?? 'development'
const channel = channelFor(buildFlavor)
const liveVersion = process.env.B3D_LIVE_VERSION ?? packageVersion
const version = process.env.B3D_VERSION ?? versionForChannel(buildFlavor, liveVersion)
const labelError = process.env.B3D_PUBLISHED_CUT === 'true' ? versionLabelError(buildFlavor, version) : null
if (labelError) throw new Error(labelError)

// The dev sources (B3D_DEV_SOURCES) are a developer's working copies standing in for what the app
// ships. Only `electron-vite dev` keeps that door: every built bundle, and so every packaged app,
// has it compiled out, so no variable found and set on a user's machine can open it.
export default defineConfig(({ command }) => ({
  main: {
    // The project token travels in the build, not in the user's environment. A checkout whose shell
    // has no token builds an app that is inert rather than one that fails: the empty string is what
    // the gate reads on any machine but the release one. This is the write-only ingest token that
    // every install is meant to carry, NEVER the owner's `phx_` configuration key: that one can read
    // and rewrite the whole project, and anything baked into a build is readable by anyone who has
    // the build.
    define: {
      __ANALYTICS_PROJECT_TOKEN__: JSON.stringify(process.env.BESPOK3D_POSTHOG_PROJECT_TOKEN ?? ''),
      __B3D_CHANNEL__: JSON.stringify(channel.buildFlavor),
      __B3D_DEV_SOURCES__: JSON.stringify(command === 'serve'),
    },
  },
  // The adapter sandbox preload runs in a sandboxed renderer, which can require only 'electron'. It
  // shares no module with the app preload, so it builds as one file; the gate's sandbox preload rail
  // checks that. isolatedEntries would enforce it, but in electron-vite 5.0.0 it fails any build run
  // outside a terminal, as in CI.
  // The main window's renderer is sandboxed too, so the app preload bundles the one package it uses
  // at run time instead of requiring it from node_modules, which a sandboxed preload cannot do.
  preload: {
    build: {
      externalizeDeps: { exclude: ['@electron-toolkit/preload'] },
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/preload/index.ts'),
          'adapter-sandbox': resolve(__dirname, 'src/preload/adapter-sandbox.ts'),
        },
      },
    },
  },
  renderer: {
    define: { __APP_VERSION__: JSON.stringify(version) },
    root: resolve(__dirname, 'src/renderer'),
    build: {
      rollupOptions: {
        input: resolve(__dirname, 'src/renderer/index.html'),
      },
    },
    resolve: {
      alias: {
        '@renderer': resolve(__dirname, 'src/renderer/src'),
        '@plugins': resolve(__dirname, '../plugins'),
      },
    },
    plugins: [react()],
  },
}))
