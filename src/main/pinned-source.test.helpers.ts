// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A drift guard compares this app with another repo's source, read at the commit pinned in
// pinned-sources.json. CI reads the same file, so a bare clone checks the same source and never
// skips, and moving a pin is one edit.
import { fileURLToPath } from 'url'
import { listPinnedFiles, pinnedSource, readPinnedFile } from '@bespok3d/tooling/pinned-source.mjs'
// Imported, not only read from disk, so every drift guard depends on the pins in vitest's module
// graph: moving a pin reruns the guards in the gate's `vitest --changed` run.
import pins from '../../pinned-sources.json'

export const PINS_FILE = fileURLToPath(new URL('../../pinned-sources.json', import.meta.url))

type PluginManifest = Record<string, unknown>

const PLUGIN_PIN_KIND = 'plugin'
// Payload copies under files/ (remote-screen ships a PWA manifest.json of its own), doc examples, build
// output, dot folders and bleeding-edge variants are not plugin manifests.
const NOT_A_PLUGIN_MANIFEST_DIR = /(^|\/)(files|doc|dist|build|node_modules|[^/]*-bleeding-edge|\.[^/]*)\//

export function pinnedRepoFile(pinName: string, filePath: string): string {
  return readPinnedFile(pinnedSource(PINS_FILE, pinName), filePath)
}

export function pinNames(): string[] {
  return Object.keys(pins)
}

export function pluginPinNames(): string[] {
  return Object.entries(pins)
    .filter(([, pin]) => 'kind' in pin && pin.kind === PLUGIN_PIN_KIND)
    .map(([pinName]) => pinName)
}

function isPluginManifestPath(filePath: string): boolean {
  const namedManifest = filePath === 'manifest.json' || filePath.endsWith('/manifest.json')

  return namedManifest && !NOT_A_PLUGIN_MANIFEST_DIR.test(filePath)
}

function manifestsInPinnedPluginRepo(pinName: string): PluginManifest[] {
  const source = pinnedSource(PINS_FILE, pinName)

  return listPinnedFiles(source)
    .filter(isPluginManifestPath)
    .sort()
    .map((manifestPath) => JSON.parse(readPinnedFile(source, manifestPath)) as PluginManifest)
}

export function pluginManifestsAtPins(): PluginManifest[] {
  return pluginPinNames().sort().flatMap(manifestsInPinnedPluginRepo)
}
