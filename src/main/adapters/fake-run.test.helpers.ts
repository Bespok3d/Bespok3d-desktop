// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// An adapter run over the fake sandbox and sessions, for tests of code that drives a run. The test file
// mocks '../adapter-sandbox' and '../ssh' with adapter-run.test.helpers, as that file explains.
import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { printerFileReadCommand } from '../compat/printer-file-read'
import { ROOT_PASSWORD_LOGIN } from '../printers/ssh-login.test.helpers'
import { AdapterRun } from './adapter-run'
import type { RunContext } from './adapter-run'
import { adapterServing, fakeCommandAnswers } from './adapter-run.test.helpers'

export const FAKE_RUN_CONTEXT: RunContext = { printerId: 'p-1733000000000', ip: '192.168.1.40' }

export function openFakeRun(extraStepIds: string[], ctx: RunContext = FAKE_RUN_CONTEXT): Promise<AdapterRun> {
  const keptRoot = mkdtempSync(join(tmpdir(), 'b3d-run-'))

  return AdapterRun.open(adapterServing(extraStepIds), { ctx, login: ROOT_PASSWORD_LOGIN }, keptRoot)
}

// What the printer answers when the app reads this file the way the compat probes do.
export function printerFileSays(printerPath: string, fileText: string): void {
  fakeCommandAnswers.set(printerFileReadCommand(printerPath), fileText)
}
