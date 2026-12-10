// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The way back to stock must work even when the adapter does not: a newer release that is broken,
// or one pulled from the list. So deactivating never asks the list. It runs the copy this printer last
// ran, the one that matches what is on it, and when that copy is missing or will not start, the copy
// this build ships.
import { AdapterRun } from './adapter-run'
import type { AdapterRunTarget } from './adapter-run'
import type { OpenedAdapter } from './adapter-package'
import { openBundledAdapter, productionDeps } from './index'
import type { AdapterLoadDeps } from './index'
import { keptCopiesRoot, openKeptCopy } from './kept-copy'

export interface EscapeDeps {
  loadDeps: AdapterLoadDeps
  keptRoot: string
}

type CopyOpener = () => Promise<OpenedAdapter | null>

interface EscapeAttempt {
  target: AdapterRunTarget
  deps: EscapeDeps
}

function productionEscapeDeps(): EscapeDeps {
  return { loadDeps: productionDeps(), keptRoot: keptCopiesRoot() }
}

export async function openEscapeRun(adapterId: string, target: AdapterRunTarget, deps: EscapeDeps = productionEscapeDeps()): Promise<AdapterRun> {
  const openers: CopyOpener[] = [
    () => openKeptCopy(deps.keptRoot, target.ctx.printerId, adapterId, deps.loadDeps.orgKey),
    () => openBundledAdapter(adapterId, deps.loadDeps),
  ]

  return firstRunStarted(openers, { target, deps }, [])
}

async function startedRun(opener: CopyOpener, attempt: EscapeAttempt): Promise<AdapterRun | null> {
  const copy = await opener()
  if (!copy) return null

  return AdapterRun.open(copy, attempt.target, attempt.deps.keptRoot)
}

// The first failure is the one thrown when nothing starts: it is about the copy the printer last ran.
async function firstRunStarted(openers: CopyOpener[], attempt: EscapeAttempt, failures: unknown[]): Promise<AdapterRun> {
  const [opener, ...laterOpeners] = openers
  if (!opener) throw failures[0] ?? new Error('No copy of this adapter is available to deactivate the printer')
  try {
    const run = await startedRun(opener, attempt)
    if (run) return run
  } catch (startError) {
    attempt.deps.loadDeps.log(`[adapters] a way back to stock did not start: ${String(startError)}`)

    return firstRunStarted(laterOpeners, attempt, [...failures, startError])
  }

  return firstRunStarted(laterOpeners, attempt, failures)
}
