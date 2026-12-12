// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The adapter copies this computer downloaded, one `.b3` per version under <store>/<adapter id>/, plus
// a note of which copy the last job ran. A stored copy is only bytes: it is proved again on every load.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'
import { isRecord } from '../is-record'
import type { LastChosenCopy } from './copy-choice'

const PACKAGE_SUFFIX = '.b3'
const LAST_CHOSEN_FILE = 'chosen.json'
// Ids and versions come from a downloaded list and become path segments, so nothing but a plain name
// may reach the disk: no separator, no "..", no leading dot.
const SAFE_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._+-]*$/

function adapterDir(storeRoot: string, adapterId: string): string {
  return join(storeRoot, safeSegment(adapterId))
}

function isSafeSegment(segment: string): boolean {
  return SAFE_SEGMENT.test(segment) && !segment.includes('..')
}

export function safeSegment(segment: string): string {
  if (!isSafeSegment(segment)) throw new Error(`"${segment}" is not a usable adapter name or version`)

  return segment
}

function copyPath(storeRoot: string, adapterId: string, version: string): string {
  return join(adapterDir(storeRoot, adapterId), `${safeSegment(version)}${PACKAGE_SUFFIX}`)
}

export function storedVersions(storeRoot: string, adapterId: string): string[] {
  const directory = adapterDir(storeRoot, adapterId)
  if (!existsSync(directory)) return []

  return readdirSync(directory)
    .filter((fileName) => fileName.endsWith(PACKAGE_SUFFIX))
    .map((fileName) => fileName.slice(0, -PACKAGE_SUFFIX.length))
}

export function storedAdapterIds(storeRoot: string): string[] {
  if (!existsSync(storeRoot)) return []

  return readdirSync(storeRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && isSafeSegment(entry.name))
    .map((entry) => entry.name)
    .filter((adapterId) => storedVersions(storeRoot, adapterId).length > 0)
}

export function readStoredCopy(storeRoot: string, adapterId: string, version: string): Buffer {
  return readFileSync(copyPath(storeRoot, adapterId, version))
}

// Written beside its final name and renamed into place, so a crash mid-write never leaves a torn copy
// that a later job would pick up.
export function saveDownloadedCopy(storeRoot: string, adapterId: string, version: string, archiveBytes: Buffer): void {
  const finalPath = copyPath(storeRoot, adapterId, version)
  mkdirSync(adapterDir(storeRoot, adapterId), { recursive: true })
  writeFileSync(`${finalPath}.partial`, archiveBytes)
  renameSync(`${finalPath}.partial`, finalPath)
}

// The note goes with the copies: a later adapter with the same id must not replay a version it never had.
export function removeStoredAdapter(storeRoot: string, adapterId: string): void {
  rmSync(adapterDir(storeRoot, adapterId), { recursive: true, force: true })
}

export function readLastChosen(storeRoot: string, adapterId: string): LastChosenCopy | null {
  const notePath = join(adapterDir(storeRoot, adapterId), LAST_CHOSEN_FILE)
  if (!existsSync(notePath)) return null
  const note = parsedNoteOrNull(readFileSync(notePath, 'utf8'))
  if (!isRecord(note) || typeof note.version !== 'string') return null

  return { version: note.version, bundledVersion: typeof note.bundledVersion === 'string' ? note.bundledVersion : null }
}

// The note only steers which copy to replay; a torn one means "no replay", never a job that cannot start.
function parsedNoteOrNull(noteText: string): unknown {
  try {
    return JSON.parse(noteText)
  } catch (parseError) {
    if (parseError instanceof SyntaxError) return null
    throw parseError
  }
}

export function writeLastChosen(storeRoot: string, adapterId: string, lastChosen: LastChosenCopy): void {
  mkdirSync(adapterDir(storeRoot, adapterId), { recursive: true })
  const notePath = join(adapterDir(storeRoot, adapterId), LAST_CHOSEN_FILE)
  writeFileSync(`${notePath}.partial`, JSON.stringify(lastChosen))
  renameSync(`${notePath}.partial`, notePath)
}
