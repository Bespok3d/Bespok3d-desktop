// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The gate once called skip_check, a helper it never defined, so a machine without `reuse` stopped
// the gate with "command not found" instead of a skip line. It also wrote every check's output to one
// fixed /tmp file, so two gates running at once read each other's results. The reporting helpers now
// come from the shared gate-lib.sh, which writes to a file of each run's own. This proves the gate
// loads them from there and keeps no copy or fixed path of its own.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const GATE_SCRIPT = readFileSync(join(REPO_ROOT, 'scripts', 'check.sh'), 'utf8')
const GATE_HELPERS = [
  'run_check',
  'skip_check',
  'gate_summary',
  'em_dash_check',
  'workflow_pinning_check',
  'shellcheck_repo',
]

function installedToolingDir() {
  const lookup = spawnSync('npx', ['--no-install', 'b3d-tooling-path'], { cwd: REPO_ROOT, encoding: 'utf8' })
  assert.equal(lookup.status, 0, lookup.stderr)
  return lookup.stdout.trim()
}

test('the gate loads its reporting helpers from the shared gate-lib.sh', () => {
  assert.match(GATE_SCRIPT, /^\. "\$B3D_TOOLING\/gate-lib\.sh"$/m)
})

test('the shared gate-lib.sh defines every helper the gate calls', () => {
  const helpersCheck = spawnSync(
    'bash',
    ['-c', `. "$1/gate-lib.sh" && declare -F ${GATE_HELPERS.join(' ')}`, 'gate-lib-probe', installedToolingDir()],
    { encoding: 'utf8' },
  )
  assert.equal(helpersCheck.status, 0, helpersCheck.stderr)
})

test('the gate defines none of the shared helpers itself', () => {
  GATE_HELPERS.forEach((helper) => assert.doesNotMatch(GATE_SCRIPT, new RegExp(`^\\s*${helper}\\s*\\(\\)`, 'm')))
})

test('the gate names no /tmp path another run could share', () => {
  assert.doesNotMatch(GATE_SCRIPT, /\/tmp\b/)
})
