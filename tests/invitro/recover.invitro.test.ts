// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { fetchCapabilities, fetchDaemonStatus, recoverPackages } from '../../src/main/daemon-client/client'
import { makeDeviceTarget } from './device-target'
import type { DeviceTarget } from './device-target'

// The CORE recovery procedures driven against a REAL daemon over cert-pinned HTTPS, written against the
// DeviceTarget seam so the same suite runs on Docker now and the U1 test bot later. Requires Docker; runs
// via scripts/invitro.sh, off the fast gate. Whether a printer is still enrolled after an OTA is the
// adapter's verify-enrolled step, which runs only in the app's sandbox: a real Electron window this
// Node harness cannot open, so this suite does not cover it.
const PORT = 2226
const harness = { target: null as DeviceTarget | null }

beforeAll(async () => {
  harness.target = makeDeviceTarget(PORT)
  await harness.target.prepare()
}, 90000)

afterAll(async () => {
  await harness.target?.teardown()
})

describe('in-vitro recovery procedures (real daemon over the wire)', () => {
  it('daemon-down -> repair: the client loses the daemon when it is killed and regains it when restarted', async () => {
    const target = harness.target!
    const before = await fetchDaemonStatus(target.daemonRecord())
    expect(before.version.length).toBeGreaterThan(0)

    await target.stopDaemon()
    await expect(fetchDaemonStatus(target.daemonRecord())).rejects.toBeTruthy()

    await target.startDaemon()
    const after = await fetchDaemonStatus(target.daemonRecord())
    expect(after.version.length).toBeGreaterThan(0)
  })

  it('recover runs over the wire and leaves the printer usable (the daemon still answers)', async () => {
    const target = harness.target!
    const result = await recoverPackages(target.daemonRecord())
    expect(result).toHaveProperty('results')

    const caps = await fetchCapabilities(target.daemonRecord())
    expect(caps).toHaveProperty('installed')
  })
})
