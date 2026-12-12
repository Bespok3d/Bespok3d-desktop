// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest'
import type { BundledPackage } from '../store/bundled-package'
import { daemonPackageSource } from './daemon-package-source'

vi.mock('../store/system-package', () => ({ openSystemPackage: () => Promise.reject(new Error('not in this test')) }))

const PAYLOAD: Record<string, string> = { 'bin/bespok3d-daemon': 'daemon bytes', 'etc/units.cfg': 'units' }

function payloadText(payloadPath: string): Buffer {
  if (!(payloadPath in PAYLOAD)) throw new Error(`the package for "bespok3d-daemon" carries no "${payloadPath}"`)

  return Buffer.from(PAYLOAD[payloadPath])
}

function daemonPackage(): BundledPackage {
  return {
    name: 'bespok3d-daemon',
    version: '0.9.0',
    trust: 'project',
    payloadPaths: Object.keys(PAYLOAD),
    payloadBytes: payloadText,
    manifestBytes: () => Buffer.from('{"name":"bespok3d-daemon"}'),
  }
}

describe('the daemon package as a client reads it', () => {
  it('serves the signed manifest under manifest.json', async () => {
    const source = daemonPackageSource(() => Promise.resolve(daemonPackage()))

    expect((await source.read('manifest.json')).toString()).toBe('{"name":"bespok3d-daemon"}')
  })

  it('serves the payload under files/', async () => {
    const source = daemonPackageSource(() => Promise.resolve(daemonPackage()))

    expect((await source.read('files/bin/bespok3d-daemon')).toString()).toBe('daemon bytes')
  })

  it('throws on a path outside the manifest and the payload', async () => {
    const source = daemonPackageSource(() => Promise.resolve(daemonPackage()))

    await expect(source.read('manifest.json.sig')).rejects.toThrow('The daemon package has no member manifest.json.sig')
  })

  it('throws on a payload path the package does not carry', async () => {
    const source = daemonPackageSource(() => Promise.resolve(daemonPackage()))

    await expect(source.read('files/missing')).rejects.toThrow('carries no "missing"')
  })

  it('opens the package once for every read of a job', async () => {
    const openPackage = vi.fn(() => Promise.resolve(daemonPackage()))
    const source = daemonPackageSource(openPackage)
    await Promise.all([source.read('manifest.json'), source.read('files/etc/units.cfg')])

    expect(openPackage).toHaveBeenCalledTimes(1)
  })

  it('opens the package again after an open that failed', async () => {
    const openPackage = vi.fn().mockRejectedValueOnce(new Error('disk busy')).mockResolvedValue(daemonPackage())
    const source = daemonPackageSource(openPackage)
    await expect(source.read('manifest.json')).rejects.toThrow('disk busy')

    expect((await source.read('manifest.json')).toString()).toBe('{"name":"bespok3d-daemon"}')
  })

  it('does not open the package until a step reads it', () => {
    const openPackage = vi.fn(() => Promise.resolve(daemonPackage()))
    daemonPackageSource(openPackage)

    expect(openPackage).not.toHaveBeenCalled()
  })
})
