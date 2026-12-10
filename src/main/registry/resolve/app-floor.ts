// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// An item may declare the oldest app that can run it (min_app_version). This app does not offer an
// item it is too old for: it counts it instead, so the store can offer the app update. Only the
// release triple is compared, so a prerelease of a release meets that release's floor.
import { compareReleases } from '@bespok3d/contract'
import type { IndexEntry, NeedsNewerApp } from '../model'

function declaredAppFloor(entry: IndexEntry): string | null {
  const floor = entry.min_app_version
  if (typeof floor !== 'string') return null

  return floor.trim().length > 0 ? floor.trim() : null
}

// Null when this app may run the entry. A null running version means the caller did not say which
// app runs, so nothing is held back.
export function needsNewerApp(entry: IndexEntry, runningAppVersion: string | null): NeedsNewerApp | null {
  const floor = declaredAppFloor(entry)
  if (!floor || !runningAppVersion) return null
  if (compareReleases(runningAppVersion, floor) >= 0) return null

  return { name: entry.name, version: entry.version, minAppVersion: floor }
}

// The same item reached through two lists is counted once.
export function distinctNeedsNewerApp(held: NeedsNewerApp[]): NeedsNewerApp[] {
  const keys = held.map((item) => `${item.name}@${item.version}`)

  return held.filter((_, position) => keys.indexOf(keys[position]) === position)
}
