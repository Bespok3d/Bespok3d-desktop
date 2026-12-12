// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { existsSync } from 'fs'
import { join } from 'path'

// A developer can point the app at local working copies of the daemon, adapters, and the built
// plugin catalog instead of the packaged bundle or a remote source, so the inner loop stays fully
// offline. B3D_DEV_SOURCES is the workspace root; the layout mirrors the published repos:
//   <root>/dist/plugins/index.json   the locally built catalog
//   <root>/daemon                    the daemon source tree
//   <root>/adapters/<id>/jinni       an adapter's jinni
// A path absent under the root falls through to normal resolution, so a partial workspace (only
// some repos checked out) still works, and an unset variable changes nothing.
//
// The door exists only in a dev run: a built app has it compiled out (see electron.vite.config.ts),
// so an adapter or a package can never be swapped by setting a variable on a user's machine. The
// in-vitro suite runs outside any electron-vite build, where the constant is not defined at all.
const DEV_SOURCES_COMPILED_IN = typeof __B3D_DEV_SOURCES__ === 'undefined' || __B3D_DEV_SOURCES__

// The other dev-only doors (the adapter simulator) close on the same switch.
export function devDoorsCompiledIn(): boolean {
  return DEV_SOURCES_COMPILED_IN
}

export function devSourcesRoot(): string | undefined {
  if (!DEV_SOURCES_COMPILED_IN) return undefined
  const root = process.env.B3D_DEV_SOURCES

  return root && root.length > 0 ? root : undefined
}

export function devSourcePath(relativePath: string): string | undefined {
  const root = devSourcesRoot()
  if (!root) return undefined
  const candidate = join(root, relativePath)

  return existsSync(candidate) ? candidate : undefined
}
