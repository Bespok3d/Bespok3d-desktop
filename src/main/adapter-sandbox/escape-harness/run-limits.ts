// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// How long each escape harness scenario may take at most, and from that how long one Electron run
// may take. The run limit only stops an Electron that hangs outside every scenario's own limits: set
// below their sum, it cuts off a run that is slow but still within bounds and hides its report.
import { HANDSHAKE_LIMIT_MS, IDENTITY_READ_LIMIT_MS } from '../timeouts'

export type HarnessMode = 'sandboxed' | 'no-sandbox' | 'sandbox-env-off'

const ESCAPE_STEP_LIMIT_MS = 60_000
const SHORT_STEP_LIMIT_MS = 3000
// Window teardown finishes on the next turns of the event loop, so the count waits for it.
export const TEARDOWN_SETTLE_MS = 500
// Chromium ends a renderer some time after its window goes; the check polls until then.
export const RENDERER_EXIT_LIMIT_MS = 5000
// The page visibility is read from the renderer after the step, while it still runs.
export const PAGE_VISIBILITY_READ_LIMIT_MS = 5000
export const SANDBOXED_STEP_LIMITS_MS = {
  'escape': ESCAPE_STEP_LIMIT_MS,
  'reboot': ESCAPE_STEP_LIMIT_MS,
  'crash': ESCAPE_STEP_LIMIT_MS,
  'hang': SHORT_STEP_LIMIT_MS,
  'over-limit': SHORT_STEP_LIMIT_MS,
  'newer-sdk': SHORT_STEP_LIMIT_MS,
} as const
export type SandboxedScenario = keyof typeof SANDBOXED_STEP_LIMITS_MS
// With the sandbox switched off the harness runs one scenario, which must be refused before its step.
export const SANDBOX_OFF_STEP_LIMIT_MS = ESCAPE_STEP_LIMIT_MS
// Opening a sandbox reads the printer's name and board serial, loads the page, then waits for the handshake.
const SCENARIO_OPEN_LIMIT_MS = 2 * IDENTITY_READ_LIMIT_MS + 2 * HANDSHAKE_LIMIT_MS
// Electron starts and quits in 250 to 450 ms on the development Mac; this leaves room for a machine
// many times slower or busier.
export const ELECTRON_START_AND_QUIT_MS = 30_000

function scenarioLimitMs(stepLimitMs: number): number {
  return SCENARIO_OPEN_LIMIT_MS + stepLimitMs + PAGE_VISIBILITY_READ_LIMIT_MS + TEARDOWN_SETTLE_MS + RENDERER_EXIT_LIMIT_MS
}

function addMs(totalMs: number, partMs: number): number {
  return totalMs + partMs
}

export function harnessRunLimitMs(mode: HarnessMode): number {
  const stepLimitsMs = mode === 'sandboxed' ? Object.values(SANDBOXED_STEP_LIMITS_MS) : [SANDBOX_OFF_STEP_LIMIT_MS]

  return stepLimitsMs.map(scenarioLimitMs).reduce(addMs, ELECTRON_START_AND_QUIT_MS)
}
