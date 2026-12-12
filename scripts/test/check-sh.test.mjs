// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The gate once called skip_check, a helper it never defined, so a machine without `reuse` stopped
// the gate with "command not found" instead of a skip line. It also wrote every check's output to one
// fixed /tmp file, so two gates running at once read each other's results. The reporting helpers now
// come from the shared gate-lib.sh, which writes to a file of each run's own. This proves the gate
// loads them from there and keeps no copy or fixed path of its own. CI once ran the gate in its
// changed-files mode, which on a fresh checkout runs no tests, and never ran the sandbox escape harness
// on Linux; the workflow tests prove the pull request gate runs everything, the harness included. Under
// pipefail, a pipe into `grep -q` fails when grep stops reading early, so a long changed-file list could
// skip the checks it should start; the last test keeps that pipe out.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const GATE_SCRIPT = readFileSync(join(REPO_ROOT, 'scripts', 'check.sh'), 'utf8')
const PR_GATE_WORKFLOW = readFileSync(join(REPO_ROOT, '.github', 'workflows', 'pr-gate.yml'), 'utf8')
const PINNED_SOURCES = JSON.parse(readFileSync(join(REPO_ROOT, 'pinned-sources.json'), 'utf8'))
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

test('the gate installs exactly the locked dependencies', () => {
  assert.match(GATE_SCRIPT, /npm --prefix "\$APP_DIR" ci\b/)
  assert.doesNotMatch(GATE_SCRIPT, /npm --prefix "\$APP_DIR" install\b/)
})

test('the pull request gate checks out no other repo: the drift guards fetch theirs at the pins the local gate reads', () => {
  assert.doesNotMatch(PR_GATE_WORKFLOW, /^\s+repository:/m)
  assert.deepEqual(Object.keys(PINNED_SOURCES).sort(), ['adapters', 'daemon'])
  Object.values(PINNED_SOURCES).forEach((pin) => assert.match(pin.commit, /^[0-9a-f]{40}$/))
})

test('the pull request gate runs the full gate on a virtual display', () => {
  assert.match(PR_GATE_WORKFLOW, /^\s+run: xvfb-run --auto-servernum bash scripts\/check\.sh full$/m)
})

test('the pull request gate switches the sandbox escape harness on', () => {
  assert.match(PR_GATE_WORKFLOW, /^\s+B3D_SANDBOX_HARNESS: '1'$/m)
})

test('the pull request gate lets Chromium create the namespaces its sandbox needs', () => {
  assert.match(PR_GATE_WORKFLOW, /^\s+run: sudo sysctl -w kernel\.apparmor_restrict_unprivileged_userns=0$/m)
})

test('the gate reads the changed-file list without a pipe into an early-exit grep', () => {
  assert.doesNotMatch(GATE_SCRIPT, /"\$CHANGED" \| grep (-[A-Za-z]*[qm]|--quiet|--silent|--max-count)/)
})
