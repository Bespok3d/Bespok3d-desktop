// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { existsSync, readFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { describe, it, expect } from 'vitest'
import {
  BOOT_SCRIPT_DEPLOY_STEP_ID, DAEMON_DEPLOY_STEP_ID, DAEMON_START_STEP_ID, DAEMON_VENV_REFRESH_STEP_ID,
  DIAGNOSE_DAEMON_STEP_ID, JINNI_DEPLOY_STEP_ID, VERIFY_ENROLLED_STEP_ID,
} from './step-ids'

const U1_CLIENT_DIR = fileURLToPath(new URL('../../../../adapters/snapmaker-u1/client/', import.meta.url))
const U1_STEP_SOURCES = ['enroll-steps/index.ts', 'daemon-checks.ts'].map((sourceFile) => `${U1_CLIENT_DIR}${sourceFile}`)
const APP_RUN_STEP_IDS = [
  DAEMON_DEPLOY_STEP_ID, DAEMON_START_STEP_ID, JINNI_DEPLOY_STEP_ID, DAEMON_VENV_REFRESH_STEP_ID,
  BOOT_SCRIPT_DEPLOY_STEP_ID, VERIFY_ENROLLED_STEP_ID, DIAGNOSE_DAEMON_STEP_ID,
]

function u1StepSource(): string {
  return U1_STEP_SOURCES.map((sourcePath) => readFileSync(sourcePath, 'utf-8')).join('\n')
}

describe('the adapter steps the app runs by name', () => {
  it.skipIf(!existsSync(U1_CLIENT_DIR)).each(APP_RUN_STEP_IDS)('include %s, still named so by the U1 adapter', (stepId) => {
    expect(u1StepSource()).toContain(`id: '${stepId}'`)
  })
})
