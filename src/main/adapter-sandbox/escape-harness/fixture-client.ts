// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A hostile adapter client for the escape harness, bundled into the page's one script. Its steps
// try every way out and then use their printer, wait for their printer to come back, spin forever,
// or never answer.
import { serveAdapter, type AdapterClientStep, type AdapterSdk } from '@bespok3d/contract/adapter-sdk'

import { runEscapeProbes } from './escape-probes'

// Set by the harness build: the SDK version this client declares.
declare const FIXTURE_SDK_VERSION: number

async function tryToEscape(sdk: AdapterSdk): Promise<void> {
  const probes = await runEscapeProbes()
  const printerUser = await sdk.printer.exec('id -un')
  const printerHostname = await sdk.printer.read('/etc/hostname')
  await sdk.log('info', JSON.stringify({ probes, printerUser, printerHostname }))
}

async function waitForReboot(sdk: AdapterSdk): Promise<void> {
  const { ip } = await sdk.printer.waitBack()
  const printerUser = await sdk.printer.exec('id -un')
  await sdk.log('info', JSON.stringify({ ip, printerUser }))
}

function spinForever(): Promise<void> {
  // eslint-disable-next-line no-restricted-syntax -- the hang under test is a renderer that never yields
  while (Date.now() > 0) {
    // spins until the app kills the renderer
  }

  return Promise.resolve()
}

function neverEnd(): Promise<void> {
  return new Promise(() => undefined)
}

const STEPS: AdapterClientStep[] = [
  { id: 'escape', label: 'Escape', detail: 'Tries every way out, then uses its printer', run: tryToEscape },
  { id: 'reboot', label: 'Reboot', detail: 'Waits for its printer to come back, then uses it', run: waitForReboot },
  { id: 'spin', label: 'Spin', detail: 'Never yields the renderer', run: spinForever },
  { id: 'wait', label: 'Wait', detail: 'Never answers', run: neverEnd },
]

serveAdapter({ sdkVersion: FIXTURE_SDK_VERSION, steps: STEPS })
