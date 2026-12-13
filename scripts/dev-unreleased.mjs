// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Which plugin sources are not on Live. The local dev bundle carries every one of them, so a plugin
// being worked on is installable from the dev build without anyone listing it by hand.
//
// Live is the signed main index the store reads. When it cannot be read (offline, or no list key in
// the workspace), a version with a prerelease suffix is the best local signal that it is not released
// yet, and the build says once that it fell back.

import { servedCatalog, verifiedIndex } from './live-index.mjs'
import { anonymousReader } from './release-http.mjs'
import { readListPublicKey } from './bundle-signing.mjs'

export const LIVE_INDEX_URL = 'https://raw.githubusercontent.com/Bespok3d/main-index/main/index.json'
const PRERELEASE_SUFFIX = /^\d+\.\d+\.\d+-/
const EMPTY_CATALOG = { units: [], collections: [] }

export function liveVersions(catalog) {
  return new Set([...catalog.units, ...catalog.collections].map((entry) => `${entry.name}@${entry.version}`))
}

// liveVersionSet is null when Live could not be read.
export function isUnreleased(manifest, liveVersionSet) {
  if (liveVersionSet === null) return PRERELEASE_SUFFIX.test(manifest.version)

  return !liveVersionSet.has(`${manifest.name}@${manifest.version}`)
}

// A child list that cannot be read only makes its own plugins count as unreleased (the safe side: they
// land in the dev bundle), so one broken repo release never turns off Live for every plugin.
function childCatalog(list, publicKey, services, warn) {
  return servedCatalog(list.url, publicKey, services, new Set([LIVE_INDEX_URL])).catch((error) => {
    warn(`Live list ${list.url} not read (${error.message}): its plugins count as unreleased`)

    return EMPTY_CATALOG
  })
}

export async function liveCatalog(rootUrl, publicKey, services, warn) {
  const { index } = await verifiedIndex(rootUrl, publicKey, services)
  const children = await Promise.all((index.lists ?? []).map((list) => childCatalog(list, publicKey, services, warn)))

  return {
    units: [...index.plugins ?? [], ...children.flatMap((child) => child.units)],
    collections: [...index.collections ?? [], ...children.flatMap((child) => child.collections)],
  }
}

export async function readLiveVersions(fsPromises, join, workspaceRoot, builder, warn) {
  const publicKey = await readListPublicKey(fsPromises, join, workspaceRoot)
  if (!publicKey) {
    warn('No list public key in this workspace: Live not read, plugins with a -suffix version count as unreleased')

    return null
  }
  const services = { http: anonymousReader(), tooling: { verifyDetached: builder.verifyDetached } }

  return liveCatalog(LIVE_INDEX_URL, publicKey, services, warn)
    .then(liveVersions)
    .catch((error) => {
      warn(`Live index not read (${error.message}): plugins with a -suffix version count as unreleased`)

      return null
    })
}
