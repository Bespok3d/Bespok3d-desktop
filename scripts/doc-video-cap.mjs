// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A plugin's doc/ tree ships inside its .b3 and inside the app, so one heavy clip weighs on every
// install. The bundler holds every packed plugin's doc videos to one cap, the plugins it adds on its
// own (the ones not on Live) included.

const MAX_DOC_VIDEO_BYTES = 15 * 1024 * 1024
const VIDEO_FILE = /\.(mp4|webm|mov)$/i

function noDocTree(error) {
  if (error.code === 'ENOENT') return []
  throw error
}

async function docVideoPaths(fsPromises, join, pluginDir) {
  const entries = await fsPromises.readdir(join(pluginDir, 'doc'), { recursive: true, withFileTypes: true }).catch(noDocTree)

  return entries.filter((entry) => entry.isFile() && VIDEO_FILE.test(entry.name)).map((entry) => join(entry.parentPath, entry.name))
}

async function videoSize(fsPromises, videoPath) {
  const { size } = await fsPromises.stat(videoPath)

  return { videoPath, size }
}

async function oversizedDocVideos(fsPromises, join, pluginDir) {
  const videoPaths = await docVideoPaths(fsPromises, join, pluginDir)
  const videos = await Promise.all(videoPaths.map((videoPath) => videoSize(fsPromises, videoPath)))

  return videos.filter((video) => video.size > MAX_DOC_VIDEO_BYTES)
}

export async function assertDocVideosWithinCap(fsPromises, join, sources) {
  const perSource = await Promise.all(sources.map((source) => oversizedDocVideos(fsPromises, join, source.dir)))
  const oversized = perSource.flat()
  if (oversized.length === 0) return
  const lines = oversized.map((video) => `${video.videoPath} (${video.size} bytes)`)

  throw new Error(`doc video exceeds the 15 MiB limit, not building:\n${lines.join('\n')}`)
}
