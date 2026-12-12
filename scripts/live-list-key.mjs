// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A release builds from main-index at its pin, so the list key the bundle names as its publisher is
// the key at that pin. The online index is signed with the key live on main-index main. When the two
// differ, the release would ship a bundle naming a key the online index no longer uses, so release.sh
// runs this first and stops.
//
//   node scripts/live-list-key.mjs   exits 1 with a plain message when the keys differ

import { realpathSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

import { pinnedSource, readPinnedFile } from '@bespok3d/tooling/pinned-source.mjs'

import { LIST_PUBLIC_KEY_IN_MAIN_INDEX } from './bundle-signing.mjs'
import { PINS_FILE } from './pinned-workspace.mjs'
import { anonymousReader } from './release-http.mjs'

const MAIN_INDEX_PIN = 'main-index'
const LIVE_BRANCH = 'main'

export function liveListKeyUrl(repository) {
  return `https://raw.githubusercontent.com/${repository}/${LIVE_BRANCH}/${LIST_PUBLIC_KEY_IN_MAIN_INDEX}`
}

// The same armored key reads the same whatever line endings or trailing newline it was saved with.
function comparableKey(armoredKey) {
  return armoredKey.replace(/\r\n/g, '\n').trim()
}

export function staleListKeyMessage(pinnedKey, liveKey, pinnedCommit) {
  if (comparableKey(pinnedKey) === comparableKey(liveKey)) return null

  return `Error: the list key at the main-index pin (${pinnedCommit}) is not the key live on main-index ${LIVE_BRANCH}. `
    + `Move the main-index pin in pinned-sources.json to a ${LIVE_BRANCH} commit that has the live key; if the key was rotated, `
    + 'also put the new key in src/main/registry/resolve/verify.ts. Nothing was built or published.'
}

function readPinnedListKey(pinsFile) {
  try {
    const source = pinnedSource(pinsFile, MAIN_INDEX_PIN)
    return { source, pinnedKey: readPinnedFile(source, LIST_PUBLIC_KEY_IN_MAIN_INDEX) }
  } catch (error) {
    throw new Error(`Error: could not read the list key at the main-index pin (${error.message}). Nothing was built or published.`)
  }
}

export async function staleListKey({ pinsFile = PINS_FILE, http = anonymousReader() } = {}) {
  const { source, pinnedKey } = readPinnedListKey(pinsFile)
  const liveKey = await http.bytes(liveListKeyUrl(source.repository)).catch((error) => {
    throw new Error(`Error: could not read the list key live on main-index ${LIVE_BRANCH} (${error.message}). Nothing was built or published.`)
  })

  return staleListKeyMessage(pinnedKey, liveKey.toString('utf8'), source.commit)
}

function reportStaleListKey(message) {
  if (message === null) return
  console.error(message)
  process.exitCode = 1
}

function reportUnreadListKey(error) {
  console.error(error.message)
  process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  await staleListKey().then(reportStaleListKey, reportUnreadListKey)
}
