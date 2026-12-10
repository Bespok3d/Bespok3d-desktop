// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The dev build number: every plugin the local dev bundle carries that is not on Live ships as
// `X.Y.Z-dev.N`, and N moves only when that plugin's source changed. The app orders -dev.N below
// -pre.N below the plain release, so a dev build never looks newer than what it will become, and a
// rising N is how the store offers the next local build as an update.
//
// N is remembered per source dir in a counter file beside the bundle. The source fingerprint (the same
// one b3-builder writes into the packed manifest) says whether the plugin changed since the number was
// handed out: same fingerprint, same number; new fingerprint, next number; new release triple, back to 1.

const COUNTER_FILE = 'dev-build-numbers.json'
const RELEASE_TRIPLE = /^(\d+\.\d+\.\d+)/

export function releaseTriple(version) {
  const match = RELEASE_TRIPLE.exec(version)
  if (!match) throw new Error(`version ${version} does not start with a release triple X.Y.Z`)

  return match[1]
}

export function devVersion(triple, buildNumber) {
  return `${triple}-dev.${buildNumber}`
}

// ceiling is the highest number ever handed out for this plugin name and triple, by any dir.
export function nextBuildNumber(previous, triple, fingerprint, ceiling) {
  if (previous && previous.triple === triple && previous.fingerprint === fingerprint) return previous.number

  return ceiling + 1
}

// Two dirs can carry the same plugin id (a plugin beside its experiment variant), and each keeps its
// own counter. A changed dir always takes a number above every one already handed out for that name,
// so one name@version never names two different builds, in one bundle or across builds.
function ceilingFor(counters, name, triple) {
  const handedOut = Object.values(counters)
    .filter((entry) => entry.name === name && entry.triple === triple)
    .map((entry) => entry.number)

  return Math.max(0, ...handedOut)
}

// Counters written before entries carried the plugin name get it from this build's sources.
function withNames(counters, sources) {
  const named = sources
    .filter((source) => counters[source.key] && !counters[source.key].name)
    .map((source) => [source.key, { ...counters[source.key], name: source.name }])

  return { ...counters, ...Object.fromEntries(named) }
}

function assignOne(counters, source) {
  const triple = releaseTriple(source.version)
  const number = nextBuildNumber(counters[source.key], triple, source.fingerprint, ceilingFor(counters, source.name, triple))

  return { ...counters, [source.key]: { name: source.name, triple, number, fingerprint: source.fingerprint } }
}

// sources: [{ key, name, version, fingerprint }] in bundle order. Returns the stamped versions by key
// and the counter state to write back.
export function assignBuildNumbers(counters, sources) {
  const updated = sources.reduce(assignOne, withNames(counters, sources))
  const versions = Object.fromEntries(sources.map((source) => [source.key, devVersion(updated[source.key].triple, updated[source.key].number)]))

  return { versions, counters: updated }
}

// A first build has no counter file yet; any other read failure is real and must stop the build.
function emptyCountersWhenMissing(error) {
  if (error.code === 'ENOENT') return '{}'
  throw error
}

async function readCounters(fsPromises, join, outputDir) {
  const text = await fsPromises.readFile(join(outputDir, COUNTER_FILE), 'utf8').catch(emptyCountersWhenMissing)

  return JSON.parse(text)
}

async function writeCounters(fsPromises, join, outputDir, counters) {
  await fsPromises.writeFile(join(outputDir, COUNTER_FILE), `${JSON.stringify(counters, null, 2)}\n`)
}

// entries: [{ dir, key, name, version, fingerprint }] in bundle order. Returns the stamped version by
// source dir, and remembers the numbers for the next build.
export async function stampDevVersions(fsPromises, join, outputDir, entries) {
  if (entries.length === 0) return new Map()
  const counters = await readCounters(fsPromises, join, outputDir)
  const { versions, counters: updated } = assignBuildNumbers(counters, entries)
  await writeCounters(fsPromises, join, outputDir, updated)

  return new Map(entries.map((entry) => [entry.dir, versions[entry.key]]))
}
