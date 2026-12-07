// SPDX-FileCopyrightText: Copyright (C) 2026 Luciano Colosio
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const releaseScript = join(repositoryRoot, 'scripts', 'release.sh')

function runRelease(argumentsList) {
  const attempt = spawnSync('bash', [releaseScript, ...argumentsList, '--dry-run'], {
    cwd: repositoryRoot,
    encoding: 'utf8',
  })

  return { ...attempt, output: `${attempt.stdout}${attempt.stderr}` }
}

test('Live publish selects a normal GitHub release by default', () => {
  const attempt = runRelease(['publish'])

  assert.equal(attempt.status, 0, attempt.output)
  assert.match(attempt.output, /as a release/)
})

test('Staging publish selects a prerelease', () => {
  const attempt = runRelease(['staging', 'publish'])

  assert.equal(attempt.status, 0, attempt.output)
  assert.match(attempt.output, /as a prerelease/)
})

test('The legacy pre target is refused', () => {
  const legacyPre = runRelease(['pre', 'publish'])

  assert.notEqual(legacyPre.status, 0)
  assert.match(legacyPre.output, /explicit 'staging' target/)
})
