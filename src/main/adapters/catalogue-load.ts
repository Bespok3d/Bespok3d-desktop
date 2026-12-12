// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Fills the adapter catalogue at startup from the copies this computer already holds, so the first
// screen can list adapters without waiting on the network. A copy the list would replace is replaced
// at the next job, which refreshes its entry.
import { bundledAdapterIds } from './bundled-adapters'
import { storedAdapterIds } from './adapter-store'
import { rememberAdapter } from './catalogue'
import { openExistingAdapter, productionDeps } from './index'
import type { AdapterLoadDeps } from './index'

export async function loadAdapterCatalogue(deps: AdapterLoadDeps = productionDeps()): Promise<void> {
  const bundledIds = heldAdapterIds('bundled', () => bundledAdapterIds(deps.registryDir), deps)
  const storedIds = heldAdapterIds('stored', () => storedAdapterIds(deps.storeRoot), deps)
  await Promise.all([...new Set([...bundledIds, ...storedIds])].map((adapterId) => rememberHeldAdapter(adapterId, deps)))
}

// A place that cannot be read, such as a torn bundled index, leaves its adapters out, never the others.
function heldAdapterIds(place: string, readIds: () => string[], deps: AdapterLoadDeps): string[] {
  try {
    return readIds()
  } catch (readError) {
    deps.log(`[adapters] the ${place} adapters could not be listed: ${String(readError)}`)

    return []
  }
}

// One copy that fails its proof leaves that adapter out, never the app without the others.
async function rememberHeldAdapter(adapterId: string, deps: AdapterLoadDeps): Promise<void> {
  try {
    rememberAdapter(await openExistingAdapter(adapterId, deps))
  } catch (openError) {
    deps.log(`[adapters] ${adapterId} is not offered: ${String(openError)}`)
  }
}
