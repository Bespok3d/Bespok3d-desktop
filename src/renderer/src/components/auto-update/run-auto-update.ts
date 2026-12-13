// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { mainProcessMessage } from '../../utils/errorMessage'
import type { AutoUpdateJob } from './auto-update-queue'
import type { AutoUpdateOutcome } from './outcome'

// The same call the store's single update makes, so the printer receives the build the user was offered.
export async function runAutoUpdate(job: AutoUpdateJob): Promise<AutoUpdateOutcome> {
  const { printerId, pluginId, version, spec } = job
  try {
    await window.b3d.store.install(printerId, pluginId, spec.vars, spec.depIds, spec.sourceUrl, spec.channel)

    return { printerId, pluginId, version, ok: true }
  } catch (err) {
    return { printerId, pluginId, version, ok: false, error: mainProcessMessage(err) }
  }
}
