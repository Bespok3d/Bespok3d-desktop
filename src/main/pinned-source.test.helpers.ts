// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A drift guard compares this app with another repo's source, read at the commit pinned in
// pinned-sources.json. CI reads the same file, so a bare clone checks the same source and never
// skips, and moving a pin is one edit.
import { fileURLToPath } from 'url'
import { pinnedSource, readPinnedFile } from '@bespok3d/tooling/pinned-source.mjs'
// Imported, not only read from disk, so every drift guard depends on the pins in vitest's module
// graph: moving a pin reruns the guards in the gate's `vitest --changed` run.
import pins from '../../pinned-sources.json'

export const PINS_FILE = fileURLToPath(new URL('../../pinned-sources.json', import.meta.url))

export function pinnedRepoFile(pinName: string, filePath: string): string {
  return readPinnedFile(pinnedSource(PINS_FILE, pinName), filePath)
}

export function pinNames(): string[] {
  return Object.keys(pins)
}
