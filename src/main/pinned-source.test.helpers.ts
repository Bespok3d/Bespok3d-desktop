// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A drift guard compares this app with another repo's source, read at the commit pinned in
// pinned-sources.json. CI reads the same file, so a bare clone checks the same source and never
// skips, and moving a pin is one edit.
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { pinnedSource, readPinnedFile } from '@bespok3d/tooling/pinned-source.mjs'

export const PINS_FILE = fileURLToPath(new URL('../../pinned-sources.json', import.meta.url))

export function pinnedRepoFile(pinName: string, filePath: string): string {
  return readPinnedFile(pinnedSource(PINS_FILE, pinName), filePath)
}

export function pinNames(): string[] {
  return Object.keys(JSON.parse(readFileSync(PINS_FILE, 'utf-8')))
}
