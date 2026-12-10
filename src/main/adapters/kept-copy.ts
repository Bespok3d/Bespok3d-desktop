// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The escape hatch: the whole proved package each printer last ran, kept as <kept>/<printer id>/<adapter
// id>.b3. If a newer adapter breaks or is pulled, this is the copy that still knows how to take that
// printer back to stock. It is only bytes on disk, so it is proved again every time it is opened.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import { userDataPath } from '../app-paths'
import { OFFICIAL_LIST_PUBLIC_KEY } from '../registry/resolve/verify'
import { declaredAdapterVersion, openAdapterPackage } from './adapter-package'
import type { OpenedAdapter } from './adapter-package'
import { safeSegment } from './adapter-store'

const PACKAGE_SUFFIX = '.b3'

export function keptCopiesRoot(): string {
  return userDataPath('adapters', 'kept')
}

// One file holds the whole copy, version included, so no crash can leave two halves that disagree.
function keptPackagePath(keptRoot: string, printerId: string, adapterId: string): string {
  return join(keptRoot, safeSegment(printerId), `${safeSegment(adapterId)}${PACKAGE_SUFFIX}`)
}

// Written beside its final name and renamed into place, so a crash never leaves a torn one.
function writeInPlace(finalPath: string, content: Buffer): void {
  writeFileSync(`${finalPath}.partial`, content)
  renameSync(`${finalPath}.partial`, finalPath)
}

export function saveKeptCopy(keptRoot: string, printerId: string, opened: OpenedAdapter): void {
  const packagePath = keptPackagePath(keptRoot, printerId, opened.id)
  mkdirSync(dirname(packagePath), { recursive: true })
  writeInPlace(packagePath, opened.archiveBytes)
}

// Null when this printer never ran this adapter from this computer. A copy that fails its proof
// throws, so the caller falls back to the build's own floor instead of running something unproved.
export async function openKeptCopy(keptRoot: string, printerId: string, adapterId: string, orgKey: string = OFFICIAL_LIST_PUBLIC_KEY): Promise<OpenedAdapter | null> {
  const packagePath = keptPackagePath(keptRoot, printerId, adapterId)
  if (!existsSync(packagePath)) return null
  const archiveBytes = readFileSync(packagePath)

  return openAdapterPackage(archiveBytes, { id: adapterId, version: declaredAdapterVersion(archiveBytes, adapterId) }, orgKey)
}
