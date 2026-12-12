// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The adapter copy this build ships with: the floor that works with no network at all. It is read
// from the adapters section of the bundled index, and its bytes are proved like any other copy.
import { existsSync, readFileSync } from 'fs'
import { basename, join } from 'path'
import { isRecord } from '../is-record'

export interface BundledAdapter {
  version: string
  archivePath: string
}

export function bundledAdapter(adapterId: string, registryDir: string): BundledAdapter | null {
  const shipped = bundledEntries(registryDir).find((entry) => entry.name === adapterId)
  if (!shipped || typeof shipped.version !== 'string' || typeof shipped.download_url !== 'string') return null

  // Only the file name is taken from the entry, so a bundled index can never point outside its folder.
  return { version: shipped.version, archivePath: join(registryDir, basename(shipped.download_url)) }
}

export function bundledAdapterIds(registryDir: string): string[] {
  return bundledEntries(registryDir)
    .map((entry) => entry.name)
    .filter((adapterId): adapterId is string => typeof adapterId === 'string')
}

function bundledEntries(registryDir: string): Record<string, unknown>[] {
  const indexPath = join(registryDir, 'index.json')
  if (!existsSync(indexPath)) return []
  const bundledIndex: unknown = JSON.parse(readFileSync(indexPath, 'utf8'))
  const adapters: unknown[] = isRecord(bundledIndex) && Array.isArray(bundledIndex.adapters) ? bundledIndex.adapters : []

  return adapters.filter(isRecord)
}
