// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The doc video cap rail: every plugin the bundler packs, the ones not on Live included, is refused
// when a doc video is over 15 MiB. The heavy file is sparse, so the test writes no real 16 MiB.
//
// Run with: node --test scripts/test/doc-video-cap.test.mjs

import { mkdirSync, mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { promises as fsPromises } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, after } from 'node:test'
import assert from 'node:assert/strict'

import { assertDocVideosWithinCap } from '../doc-video-cap.mjs'

const CAP_BYTES = 15 * 1024 * 1024
const scratchDirs = []

after(function removeScratchDirs() {
  scratchDirs.forEach((scratchDir) => rmSync(scratchDir, { recursive: true, force: true }))
})

function pluginWithVideo(videoName, videoBytes) {
  const pluginDir = mkdtempSync(join(tmpdir(), 'doc-video-cap-'))
  scratchDirs.push(pluginDir)
  mkdirSync(join(pluginDir, 'doc', 'media'), { recursive: true })
  const videoPath = join(pluginDir, 'doc', 'media', videoName)
  writeFileSync(videoPath, '')
  truncateSync(videoPath, videoBytes)

  return { dir: pluginDir }
}

test('a doc video over the cap, in a nested doc folder, stops the build', async () => {
  const heavy = pluginWithVideo('demo.MP4', CAP_BYTES + 1)
  await assert.rejects(assertDocVideosWithinCap(fsPromises, join, [heavy]), /demo\.MP4/)
})

test('a doc video at the cap passes', async () => {
  const atCap = pluginWithVideo('demo.webm', CAP_BYTES)
  await assertDocVideosWithinCap(fsPromises, join, [atCap])
})

test('a heavy file that is not a video passes', async () => {
  const image = pluginWithVideo('poster.png', CAP_BYTES + 1)
  await assertDocVideosWithinCap(fsPromises, join, [image])
})

test('a plugin with no doc folder passes', async () => {
  const bare = mkdtempSync(join(tmpdir(), 'doc-video-cap-'))
  scratchDirs.push(bare)
  await assertDocVideosWithinCap(fsPromises, join, [{ dir: bare }])
})
