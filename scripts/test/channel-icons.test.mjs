// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { channelFor } from '../channels.mjs'
import { electronBuilderConfig } from '../electron-builder.config.mjs'

const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const BUILD_FLAVORS = ['live', 'staging', 'development']

test('each app channel ships its own icon on every platform', () => {
  BUILD_FLAVORS.forEach(buildFlavor => {
    const builderConfig = electronBuilderConfig(buildFlavor, '1.0.0')
    const iconBase = channelFor(buildFlavor).icon
    assert.deepEqual([builderConfig.mac.icon, builderConfig.win.icon, builderConfig.linux.icon], [`${iconBase}.icns`, `${iconBase}.png`, `${iconBase}.png`])
  })
})

function iconDigest(iconFile) {
  return createHash('sha256').update(readFileSync(join(repositoryRoot, iconFile))).digest('hex')
}

test('each app channel has its own icon image', () => {
  const iconBases = BUILD_FLAVORS.map(buildFlavor => channelFor(buildFlavor).icon)
  const pngDigests = iconBases.map(iconBase => iconDigest(`${iconBase}.png`))
  const icnsDigests = iconBases.map(iconBase => iconDigest(`${iconBase}.icns`))
  assert.equal(new Set(pngDigests).size, BUILD_FLAVORS.length)
  assert.equal(new Set(icnsDigests).size, BUILD_FLAVORS.length)
})
