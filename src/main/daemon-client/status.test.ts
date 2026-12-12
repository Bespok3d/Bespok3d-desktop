// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'fs'
import { X509Certificate } from 'crypto'

const fixtureCertificate = readFileSync(new URL('./__fixtures__/daemon-cert.pem', import.meta.url), 'utf8')

vi.mock('./client', () => ({
  fetchDaemonStatus: vi.fn(), fetchCapabilities: vi.fn(), fetchSelfCheck: vi.fn(),
}))
const offeredDaemon = vi.hoisted(() => ({ build: { version: '0.12.12-dev' } as { version: string; fingerprint?: string } }))

vi.mock('./expected-version', () => ({ expectedDaemonVersion: () => offeredDaemon.build.version, expectedDaemonBuild: () => offeredDaemon.build }))
vi.mock('./license-client', () => ({ fetchDaemonLicense: vi.fn() }))
vi.mock('../printers', () => {
  const loadPrinters = vi.fn().mockReturnValue([])

  return {
    loadPrinters, loadPrinter: (id: string) => loadPrinters().find((saved: { id: string }) => saved.id === id) ?? null,
    updatePrinter: vi.fn(), probeDaemonPort: vi.fn().mockResolvedValue('refused'),
    checkMoonraker: vi.fn(), checkSshOpen: vi.fn(), sshPortOf: vi.fn().mockReturnValue(22), resolveLiveAddress: vi.fn().mockResolvedValue('192.0.2.5'),
    knownAddresses: vi.fn().mockReturnValue([]),
    gradeReach: (moonrakerOpen: boolean, sshOpen: boolean) => {
      if (sshOpen) return 'recoverable'

      return moonrakerOpen ? 'alive-no-ssh' : 'offline'
    },
  }
})
vi.mock('../mdns/arp', () => ({ macForIp: vi.fn().mockReturnValue(undefined) }))
// The adapters this build registers, as parseCaps sees them when it keys the jinni version by package.
vi.mock('../adapters/catalogue', () => ({
  listAdapters: () => [{ id: 'klipper-generic', jinniPackage: 'bespok3d-jinni-klipper-linux' }],
}))

import {
  summarizeDrift, dedupeEndpoints, parseCaps, daemonNeedsUpdate, assertDaemonVersion,
  verifyDaemonVersion, getManagedRecord, recordOrThrow, checkDaemonRecord, switchedOffCorrection,
} from './status'
import { fetchDaemonStatus, fetchCapabilities, fetchSelfCheck } from './client'
import { fetchDaemonLicense } from './license-client'
import { DaemonHttpError } from './transport'
import { loadPrinters, updatePrinter, probeDaemonPort, checkMoonraker, checkSshOpen, resolveLiveAddress, sshPortOf } from '../printers'
import type { SelfCheckResult } from './client'

beforeEach(() => {
  vi.clearAllMocks()
  offeredDaemon.build = { version: '0.12.12-dev' }
})

describe('summarizeDrift', () => {
  it('returns an empty list when the daemon reports ok=true', () => {
    expect(summarizeDrift({ ok: true, drift: [] })).toEqual([])
  })

  it('returns one entry per affected plugin with its symlink issue count', () => {
    const driftPresent: SelfCheckResult = {
      ok: false,
      drift: [
        { plugin_id: 'camera-hw-accel', symlink_issues: [{ kind: 'missing', link_path: '/some/path' }, { kind: 'wrong_target', link_path: '/other/path', expected_target: '/x', actual_target: '/y' }] },
        { plugin_id: 'rfid-ntag', symlink_issues: [{ kind: 'not_a_symlink', link_path: '/another' }] },
      ],
    }
    expect(summarizeDrift(driftPresent)).toEqual([
      { pluginId: 'camera-hw-accel', symlinkIssueCount: 2 },
      { pluginId: 'rfid-ntag', symlinkIssueCount: 1 },
    ])
  })
})

describe('dedupeEndpoints', () => {
  it('drops endpoints that repeat the same url, keeping first position', () => {
    const withDuplicate = [
      { label: 'Fluidd', url: 'https://printer.local/' },
      { label: 'Moonraker API', url: 'https://printer.local:7125/' },
      { label: 'Fluidd', url: 'https://printer.local/' },
    ]
    expect(dedupeEndpoints(withDuplicate)).toEqual([
      { label: 'Fluidd', url: 'https://printer.local/' },
      { label: 'Moonraker API', url: 'https://printer.local:7125/' },
    ])
  })

  it('keeps distinct urls that happen to share a label', () => {
    const sameLabel = [
      { label: 'Camera', url: 'https://printer.local/webcam/' },
      { label: 'Camera', url: 'https://printer.local/webcam2/' },
    ]
    expect(dedupeEndpoints(sameLabel)).toEqual(sameLabel)
  })
})

describe('parseCaps', () => {
  it('substitutes the host into endpoint urls and reads installed versions', () => {
    const caps = {
      installed: { spoolman: '0.1.8' },
      endpoints: [{ label: 'Fluidd', url: 'https://{host}/' }],
      firmware_version: '1.4.0.246', jinni_version: '0.1.1', capability_flags: ['overlay'], interface_extras: ['lmd-control'],
    } as never
    const parsed = parseCaps(caps, { ip: '192.0.2.5' })
    expect(parsed.installedIds).toEqual(['spoolman'])
    expect(parsed.installedVersions).toEqual({ spoolman: '0.1.8' })
    expect(parsed.endpoints).toEqual([{ label: 'Fluidd', url: 'https://192.0.2.5/' }])
    expect(parsed.firmwareVersion).toBe('1.4.0.246')
    expect(parsed.jinniVersion).toBe('0.1.1')
  })

  it('tolerates a legacy installed list (no versions) by mapping ids to empty strings', () => {
    const parsed = parseCaps({ installed: ['spoolman', 'rfid-ntag'] } as never, { ip: '192.0.2.5' })
    expect(parsed.installedIds).toEqual(['spoolman', 'rfid-ntag'])
    expect(parsed.installedVersions).toEqual({ spoolman: '', 'rfid-ntag': '' })
  })

  it('carries the build fingerprints the daemon names for plugins and machinery', () => {
    const caps = { installed: { spoolman: '0.1.8' }, installed_fingerprints: { spoolman: 'aa11' }, machinery_fingerprints: { 'bespok3d-daemon': 'bb22' } } as never
    const parsed = parseCaps(caps, { ip: '192.0.2.5' })

    expect(parsed.installedFingerprints).toEqual({ spoolman: 'aa11' })
    expect(parsed.machineryFingerprints).toEqual({ 'bespok3d-daemon': 'bb22' })
  })

  it('reads no fingerprints from an older daemon that names none', () => {
    const parsed = parseCaps({ installed: {} } as never, { ip: '192.0.2.5' })

    expect(parsed.installedFingerprints).toEqual({})
    expect(parsed.machineryFingerprints).toEqual({})
  })
})

describe('parseCaps machinery versions', () => {
  // The daemon is on the printer but is not in the plugin list it reports, so without this the store
  // has no version for it and its card offers to install the daemon that is answering the request.
  it('carries the running daemon version as machinery, keyed by its package name', () => {
    const parsed = parseCaps({ installed: {}, adapter: 'snapmaker-u1' } as never, { ip: '192.0.2.5', daemonVersion: '0.12.23' })

    expect(parsed.machineryVersions).toEqual({ 'bespok3d-daemon': '0.12.23' })
  })

  // The klipper-linux jinni answers 'klipper-linux' (its code base, not a registered id) if its layout
  // file is ever missing. The record still knows what the printer was enrolled as, and that is what
  // keys the jinni version; without it the store would offer to install the jinni already running.
  it('keys the jinni version by the adapter the record was enrolled under when the printer names an unregistered one', () => {
    const caps = { installed: {}, adapter: 'klipper-linux', jinni_version: '0.2.0' } as never
    const parsed = parseCaps(caps, { ip: '10.0.0.5', daemonVersion: '0.14.1', adapter: 'klipper-generic' })

    expect(parsed.machineryVersions).toEqual({ 'bespok3d-daemon': '0.14.1', 'bespok3d-jinni-klipper-linux': '0.2.0' })
  })

  it('reports no machinery version for a printer whose daemon version is not known yet', () => {
    const parsed = parseCaps({ installed: {}, adapter: 'snapmaker-u1' } as never, { ip: '192.0.2.5' })

    expect(parsed.machineryVersions).toEqual({})
  })
})

describe('daemonNeedsUpdate', () => {
  it('signals an update when the printer reports an older daemon than the app bundles', () => {
    expect(daemonNeedsUpdate('0.10.31-dev')).toBe(true)
  })

  it('signals an update when the printer never reported a version', () => {
    expect(daemonNeedsUpdate(undefined)).toBe(true)
  })

  it('does not signal when the printer already runs the bundled version', () => {
    expect(daemonNeedsUpdate('0.12.12-dev')).toBe(false)
  })

  it('never proposes a downgrade when the printer runs a newer daemon than the app bundles', () => {
    expect(daemonNeedsUpdate('0.13.0-dev')).toBe(false)
  })

  // A daemon rebuilt under the same version number used to go unnoticed: the version check alone
  // called the printer current while it ran different bytes.
  it('signals an update when the printer runs the same version built from different bytes', () => {
    offeredDaemon.build = { version: '0.12.12-dev', fingerprint: 'aa11' }

    expect(daemonNeedsUpdate('0.12.12-dev', 'bb22')).toBe(true)
  })

  it('never proposes an older daemon, whatever the fingerprints say', () => {
    offeredDaemon.build = { version: '0.12.12-dev', fingerprint: 'aa11' }

    expect(daemonNeedsUpdate('0.13.0-dev', 'bb22')).toBe(false)
  })

  it('compares versions alone when the printer names no fingerprint', () => {
    offeredDaemon.build = { version: '0.12.12-dev', fingerprint: 'aa11' }

    expect(daemonNeedsUpdate('0.12.12-dev')).toBe(false)
  })
})

describe('assertDaemonVersion', () => {
  it('throws when the printer did not come back on the bundled version after an update', () => {
    expect(() => assertDaemonVersion('0.10.31-dev')).toThrow(/expected 0\.12\.12-dev/)
  })

  it('throws when the daemon reports no version', () => {
    expect(() => assertDaemonVersion(undefined)).toThrow()
  })

  it('passes only when the printer reports exactly the bundled version', () => {
    expect(() => assertDaemonVersion('0.12.12-dev')).not.toThrow()
  })
})

describe('verifyDaemonVersion', () => {
  const anyRecord = {} as Parameters<typeof verifyDaemonVersion>[0]

  it('resolves when the printer reports the bundled version', async () => {
    vi.mocked(fetchDaemonStatus).mockResolvedValueOnce({ ok: true, version: '0.12.12-dev' })
    await expect(verifyDaemonVersion(anyRecord, 1)).resolves.toBeUndefined()
  })

  // A printer can legitimately run a daemon newer than the one this app bundles: another machine on a
  // newer app updated it. That is not a failed deploy, so it must not be reported as one.
  it('resolves when the printer reports a daemon newer than the bundled one', async () => {
    vi.mocked(fetchDaemonStatus).mockResolvedValueOnce({ ok: true, version: '0.13.4' })
    await expect(verifyDaemonVersion(anyRecord, 1)).resolves.toBeUndefined()
  })

  it('fails cleanly (does not hang) when the printer stays on an older version', async () => {
    vi.mocked(fetchDaemonStatus).mockResolvedValue({ ok: true, version: '0.10.31-dev' })
    await expect(verifyDaemonVersion(anyRecord, 1)).rejects.toThrow(/expected 0\.12\.12-dev/)
  })

  it('fails cleanly (does not hang) when /status never answers', async () => {
    vi.mocked(fetchDaemonStatus).mockRejectedValue(new Error('daemon request timed out'))
    await expect(verifyDaemonVersion(anyRecord, 1)).rejects.toThrow()
  })
})

describe('getManagedRecord', () => {
  it('throws when the record has no daemon token or cert', () => {
    vi.mocked(loadPrinters).mockReturnValue([{ id: 'p1' } as never])
    expect(() => getManagedRecord('p1')).toThrow('printer not managed')
  })

  it('returns the record when it is managed', () => {
    const managed = { id: 'p1', daemonToken: 'T', daemonCert: 'C' }
    vi.mocked(loadPrinters).mockReturnValue([managed as never])
    expect(getManagedRecord('p1')).toBe(managed)
  })
})

describe('recordOrThrow', () => {
  it('throws when no record matches the id', () => {
    vi.mocked(loadPrinters).mockReturnValue([])
    expect(() => recordOrThrow('missing')).toThrow('printer not found')
  })

  it('returns the record regardless of whether it is managed', () => {
    const unmanaged = { id: 'p1' }
    vi.mocked(loadPrinters).mockReturnValue([unmanaged as never])
    expect(recordOrThrow('p1')).toBe(unmanaged)
  })
})

function mockManagedRecord(): void {
  vi.mocked(loadPrinters).mockReturnValue([{ id: 'p1', ip: '192.0.2.5', daemonToken: 'T', daemonCert: 'C' } as never])
}
function mockDaemonAnswers(version: string): void {
  vi.mocked(probeDaemonPort).mockResolvedValue('open')
  vi.mocked(fetchDaemonStatus).mockResolvedValue({ ok: true, version })
  vi.mocked(fetchCapabilities).mockResolvedValue({ installed: {}, endpoints: [] } as never)
  vi.mocked(fetchSelfCheck).mockResolvedValue({ ok: true, drift: [] })
}

describe('checkDaemonRecord (connection ladder)', () => {
  it('reports offline when the printer record is unknown', async () => {
    vi.mocked(loadPrinters).mockReturnValue([])
    expect(await checkDaemonRecord('missing')).toEqual({ isManaged: false, holdsDaemonAccess: false, reach: 'offline', sshOpen: false, accessState: 'offline', ip: '', networkInterfaces: [] })
  })

  it('grades the moonraker/ssh ladder when the daemon does not answer', async () => {
    mockManagedRecord()
    vi.mocked(probeDaemonPort).mockResolvedValue('refused')
    vi.mocked(checkMoonraker).mockResolvedValue(true)
    vi.mocked(checkSshOpen).mockResolvedValue(true)
    expect(await checkDaemonRecord('p1')).toEqual({ isManaged: false, holdsDaemonAccess: true, reach: 'recoverable', sshOpen: true, accessState: 'daemon-absent', ip: '192.0.2.5', networkInterfaces: [] })
  })

  it('asks the SSH port the printer really uses, not always the standard one', async () => {
    mockManagedRecord()
    vi.mocked(sshPortOf).mockReturnValueOnce(2222)
    vi.mocked(checkMoonraker).mockResolvedValue(true)
    vi.mocked(checkSshOpen).mockResolvedValue(true)
    await checkDaemonRecord('p1')

    expect(checkSshOpen).toHaveBeenCalledWith('192.0.2.5', 2222)
  })

  it('reports managed with metadata when the daemon answers', async () => {
    mockManagedRecord()
    mockDaemonAnswers('0.12.12-dev')
    const result = await checkDaemonRecord('p1')
    expect(result.isManaged).toBe(true)
    expect(result.reach).toBe('managed')
    expect(result.daemonVersion).toBe('0.12.12-dev')
    expect(result.daemonUpdateAvailable).toBe(false)
  })

  // The daemon is not in the plugin tree it reports, so this answer is the only way the store learns
  // it is on the printer at all. Saved to the record and left out of the answer, it reached the store
  // on the next app start only, and until then the daemon card offered to install what was running.
  it('carries what the printer runs of bespok3d itself, not only its plugin list', async () => {
    mockManagedRecord()
    mockDaemonAnswers('0.12.23')

    const result = await checkDaemonRecord('p1')

    expect(result.machineryVersions).toEqual({ 'bespok3d-daemon': '0.12.23' })
  })
})

// After an OTA the daemon stops answering. The renderer offers repair or recover only when it knows this
// app holds access to that daemon, and the credentials behind that fact never leave main.
describe('checkDaemonRecord says whether this app holds access to the daemon', () => {
  function printerAnswersOnlySsh(): void {
    vi.mocked(probeDaemonPort).mockResolvedValue('refused')
    vi.mocked(checkMoonraker).mockResolvedValue(true)
    vi.mocked(checkSshOpen).mockResolvedValue(true)
  }

  it('says yes for a printer this app was granted access to, with no enrollment of its own', async () => {
    vi.mocked(loadPrinters).mockReturnValue([{ id: 'p1', ip: '192.0.2.5', daemonToken: 'T', daemonCert: 'C' } as never])
    printerAnswersOnlySsh()

    expect((await checkDaemonRecord('p1')).holdsDaemonAccess).toBe(true)
  })

  it('says no for a printer this app never had access to', async () => {
    vi.mocked(loadPrinters).mockReturnValue([{ id: 'p1', ip: '192.0.2.5' } as never])
    printerAnswersOnlySsh()

    expect((await checkDaemonRecord('p1')).holdsDaemonAccess).toBe(false)
  })

  it('says yes when the access was granted while the probe was still running', async () => {
    const beforeGrant = { id: 'p1', ip: '192.0.2.5' }
    vi.mocked(loadPrinters).mockReturnValueOnce([beforeGrant as never]).mockReturnValue([{ ...beforeGrant, daemonToken: 'T', daemonCert: 'C' } as never])
    printerAnswersOnlySsh()

    expect((await checkDaemonRecord('p1')).holdsDaemonAccess).toBe(true)
  })

  it('says yes on the managed answer too', async () => {
    mockManagedRecord()
    mockDaemonAnswers('0.12.12-dev')

    expect((await checkDaemonRecord('p1')).holdsDaemonAccess).toBe(true)
  })
})

describe('checkDaemonRecord with an unreachable daemon port', () => {
  it('does not infer authorization from a timed-out port when another service answers', async () => {
    vi.mocked(loadPrinters).mockReturnValue([{ id: 'p1', ip: '192.0.2.10' } as never])
    vi.mocked(probeDaemonPort).mockResolvedValue('unreachable')
    vi.mocked(checkMoonraker).mockResolvedValue(true)
    vi.mocked(checkSshOpen).mockResolvedValue(false)

    const result = await checkDaemonRecord('p1')

    expect(result.accessState).toBe('unrecognized')
    expect(result.isManaged).toBe(false)
    expect(fetchDaemonLicense).not.toHaveBeenCalled()
    expect(updatePrinter).not.toHaveBeenCalled()
  })
})

describe('checkDaemonRecord separates service presence from authorization', () => {
  it('recognizes a daemon for a fresh profile without issuing SSH probes or an enrollment action', async () => {
    vi.mocked(loadPrinters).mockReturnValue([{ id: 'p1', ip: '192.0.2.10' } as never])
    vi.mocked(probeDaemonPort).mockResolvedValue('open')
    vi.mocked(fetchDaemonLicense).mockResolvedValue({ version: '0.12.12', certificateFingerprint: 'AA:BB' })

    const result = await checkDaemonRecord('p1')

    expect(result.accessState).toBe('present-awaiting-access')
    expect(result.isManaged).toBe(false)
    expect(checkSshOpen).not.toHaveBeenCalled()
    expect(checkMoonraker).not.toHaveBeenCalled()
    expect(fetchDaemonLicense).toHaveBeenCalledTimes(1)
  })

  it('uses actual authorization rejection evidence even when another endpoint fails', async () => {
    vi.mocked(loadPrinters).mockReturnValue([{ id: 'p1', ip: '192.0.2.10', daemonToken: 'fixture-token', daemonCert: fixtureCertificate, accessIdentity: 'fixture-client' } as never])
    vi.mocked(probeDaemonPort).mockResolvedValue('open')
    vi.mocked(fetchDaemonStatus).mockRejectedValue(new DaemonHttpError(500, 'maintenance', 'daemon 500'))
    vi.mocked(fetchCapabilities).mockRejectedValue(new DaemonHttpError(401, 'unauthorized', 'daemon 401'))
    vi.mocked(fetchDaemonLicense).mockResolvedValue({ version: '0.12.12', certificateFingerprint: new X509Certificate(fixtureCertificate).fingerprint256 })

    const result = await checkDaemonRecord('p1')

    expect(result.accessState).toBe('credentials-rejected')
    expect(checkSshOpen).not.toHaveBeenCalled()
    expect(updatePrinter).not.toHaveBeenCalled()
    expect(fetchDaemonLicense).not.toHaveBeenCalledWith(expect.objectContaining({ method: 'POST' }))
  })

  it('does not call saved credentials rejected when the daemon responds with a service error', async () => {
    vi.mocked(loadPrinters).mockReturnValue([{ id: 'p1', ip: '192.0.2.10', daemonToken: 'fixture-token', daemonCert: fixtureCertificate, accessIdentity: 'fixture-client' } as never])
    vi.mocked(probeDaemonPort).mockResolvedValue('open')
    vi.mocked(fetchDaemonStatus).mockRejectedValue(new DaemonHttpError(500, 'maintenance', 'daemon 500'))
    vi.mocked(fetchCapabilities).mockRejectedValue(new Error('service unavailable'))
    vi.mocked(fetchDaemonLicense).mockResolvedValue({ version: '0.12.12', certificateFingerprint: new X509Certificate(fixtureCertificate).fingerprint256 })

    const result = await checkDaemonRecord('p1')

    expect(result.accessState).toBe('unrecognized')
    expect(updatePrinter).not.toHaveBeenCalled()
    expect(checkSshOpen).not.toHaveBeenCalled()
  })
})

describe('saved access identity evidence', () => {
  it('does not infer a pending request from a saved client identity alone', async () => {
    vi.mocked(loadPrinters).mockReturnValue([{ id: 'p1', ip: '192.0.2.10', accessIdentity: 'fixture-client' } as never])
    vi.mocked(probeDaemonPort).mockResolvedValue('open')
    vi.mocked(fetchDaemonLicense).mockResolvedValue({ version: '0.12.12', certificateFingerprint: 'AA:BB' })

    const result = await checkDaemonRecord('p1')

    expect(result.accessState).toBe('unrecognized')
    expect(checkSshOpen).not.toHaveBeenCalled()
    expect(updatePrinter).not.toHaveBeenCalled()
  })
})

describe('daemon certificate identity checks', () => {
  it('flags a changed certificate without authorizing or replacing the saved credentials', async () => {
    vi.mocked(loadPrinters).mockReturnValue([{ id: 'p1', ip: '192.0.2.10', daemonToken: 'fixture-token', daemonCert: fixtureCertificate } as never])
    vi.mocked(probeDaemonPort).mockResolvedValue('open')
    vi.mocked(fetchDaemonStatus).mockRejectedValue(new Error('certificate identity mismatch'))
    vi.mocked(fetchCapabilities).mockRejectedValue(new Error('certificate identity mismatch'))
    vi.mocked(fetchDaemonLicense).mockResolvedValue({ version: '0.12.12', certificateFingerprint: 'AA:BB' })

    const result = await checkDaemonRecord('p1')

    expect(result.accessState).toBe('identity-changed')
    expect(result.isManaged).toBe(false)
    expect(updatePrinter).not.toHaveBeenCalled()
  })

  it('reports a missing saved certificate distinctly', async () => {
    vi.mocked(loadPrinters).mockReturnValue([{ id: 'p1', ip: '192.0.2.10', daemonToken: 'fixture-token' } as never])
    vi.mocked(probeDaemonPort).mockResolvedValue('open')
    vi.mocked(fetchDaemonLicense).mockResolvedValue({ version: '0.12.12', certificateFingerprint: 'AA:BB' })

    expect((await checkDaemonRecord('p1')).accessState).toBe('certificate-missing')
  })

  it('keeps an arbitrary HTTPS response unrecognized and never falls through to SSH', async () => {
    vi.mocked(loadPrinters).mockReturnValue([{ id: 'p1', ip: '192.0.2.10' } as never])
    vi.mocked(probeDaemonPort).mockResolvedValue('open')
    vi.mocked(fetchDaemonLicense).mockRejectedValue(new Error('malformed license'))

    const result = await checkDaemonRecord('p1')

    expect(result.accessState).toBe('unrecognized')
    expect(result.isManaged).toBe(false)
    expect(checkSshOpen).not.toHaveBeenCalled()
  })
})

describe('checkDaemonRecord learns the daemon-minted printer uuid', () => {
  const MINTED_UUID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'

  it('captures printer_uuid from /status onto the record and the probe result', async () => {
    mockManagedRecord()
    mockDaemonAnswers('0.12.12-dev')
    vi.mocked(fetchDaemonStatus).mockResolvedValue({ ok: true, version: '0.12.12-dev', printer_uuid: MINTED_UUID })

    const result = await checkDaemonRecord('p1')

    expect(result.printerUuid).toBe(MINTED_UUID)
    expect(vi.mocked(updatePrinter)).toHaveBeenCalledWith('p1', expect.objectContaining({ printerUuid: MINTED_UUID }))
  })

  it('never patches (so never clears) the recorded uuid when an old daemon omits the key or reports null', async () => {
    mockManagedRecord()
    mockDaemonAnswers('0.12.12-dev')
    vi.mocked(fetchDaemonStatus).mockResolvedValue({ ok: true, version: '0.12.12-dev', printer_uuid: null })

    const result = await checkDaemonRecord('p1')

    expect(result.printerUuid).toBeUndefined()
    const patch = vi.mocked(updatePrinter).mock.calls[0][1]
    expect(patch).not.toHaveProperty('printerUuid')
  })
})

describe('checkDaemonRecord follows a moved or recycled IP (Bug B)', () => {
  it('grades offline (not alive-no-ssh) when only a foreign device answers at the recorded IP', async () => {
    mockManagedRecord()
    vi.mocked(probeDaemonPort).mockResolvedValue('refused')
    vi.mocked(checkMoonraker).mockResolvedValue(false)
    vi.mocked(checkSshOpen).mockResolvedValue(false)
    expect(await checkDaemonRecord('p1')).toEqual({ isManaged: false, holdsDaemonAccess: true, reach: 'offline', sshOpen: false, accessState: 'offline', ip: '192.0.2.5', networkInterfaces: [] })
  })

  it('follows the printer to the live IP (resolved among candidates) and re-probes + returns it', async () => {
    mockManagedRecord()
    // Daemon down at the recorded .5; resolveLiveAddress finds it answering at the moved .9.
    vi.mocked(resolveLiveAddress).mockResolvedValue('192.0.2.9')
    vi.mocked(probeDaemonPort).mockImplementation(async (ip: string) => ip === '192.0.2.9' ? 'open' : 'refused')
    vi.mocked(fetchDaemonStatus).mockResolvedValue({ ok: true, version: '0.12.12-dev' })
    vi.mocked(fetchCapabilities).mockResolvedValue({ installed: {}, endpoints: [] } as never)
    vi.mocked(fetchSelfCheck).mockResolvedValue({ ok: true, drift: [] })
    const result = await checkDaemonRecord('p1')
    expect(result.isManaged).toBe(true)
    expect(result.reach).toBe('managed')
    expect(result.ip).toBe('192.0.2.9')
  })

  it('keeps an unrecognized daemon at the resolved live address out of the authorization path', async () => {
    mockManagedRecord()
    vi.mocked(resolveLiveAddress).mockResolvedValue('192.0.2.9')
    vi.mocked(probeDaemonPort).mockImplementation(async (ip: string) => ip === '192.0.2.9' ? 'open' : 'refused')
    vi.mocked(checkMoonraker).mockResolvedValue(false)
    vi.mocked(checkSshOpen).mockResolvedValue(true)
    vi.mocked(fetchDaemonStatus).mockRejectedValue(new Error('transport unavailable'))
    vi.mocked(fetchCapabilities).mockRejectedValue(new Error('transport unavailable'))
    vi.mocked(fetchDaemonLicense).mockRejectedValue(new Error('malformed license'))

    const result = await checkDaemonRecord('p1')

    expect(result.accessState).toBe('unrecognized')
    expect(result.isManaged).toBe(false)
    expect(result.ip).toBe('192.0.2.9')
    expect(checkSshOpen).toHaveBeenCalledWith('192.0.2.5', 22)
    expect(checkSshOpen).not.toHaveBeenCalledWith('192.0.2.9', 22)
  })
})

describe('switchedOffCorrection (the printer decides, not the app records)', () => {
  const managed = { id: 'p1', status: 'managed' } as never
  const offRecord = { id: 'p1', status: 'deactivated', deactivated: true, deactivatedAt: '2026-01-01T00:00:00.000Z' } as never

  it('marks a printer deactivated when the printer says it is switched off', () => {
    const patch = switchedOffCorrection(managed, { ok: true, switched_off: true })
    expect(patch.status).toBe('deactivated')
    expect(patch.deactivated).toBe(true)
    expect(typeof patch.deactivatedAt).toBe('string')
  })

  it('switches the record back on when the printer no longer reports it off', () => {
    expect(switchedOffCorrection(offRecord, { ok: true, switched_off: false }))
      .toEqual({ deactivated: false, status: 'managed', deactivatedAt: undefined })
  })

  it('changes nothing when the record already agrees with the printer', () => {
    expect(switchedOffCorrection(managed, { ok: true, switched_off: false })).toEqual({})
    expect(switchedOffCorrection(offRecord, { ok: true, switched_off: true })).toEqual({})
  })

  it('reads a daemon too old to answer the question as switched on', () => {
    expect(switchedOffCorrection(managed, { ok: true })).toEqual({})
  })
})

describe('checkDaemonRecord carries the switched-off fact off the printer', () => {
  it('reports switchedOff and writes the deactivated status onto the record', async () => {
    mockManagedRecord()
    mockDaemonAnswers('0.12.12-dev')
    vi.mocked(fetchSelfCheck).mockResolvedValue({ ok: true, switched_off: true, drift: [] })

    const result = await checkDaemonRecord('p1')

    expect(result.switchedOff).toBe(true)
    expect(vi.mocked(updatePrinter)).toHaveBeenCalledWith('p1', expect.objectContaining({ status: 'deactivated' }))
  })

  it('reports a printer that is on as not switched off', async () => {
    mockManagedRecord()
    mockDaemonAnswers('0.12.12-dev')

    const result = await checkDaemonRecord('p1')

    expect(result.switchedOff).toBe(false)
  })
})

describe('checkDaemonRecord carries reboot_required off the printer', () => {
  it('reports the tokens the printer says need a power cycle', async () => {
    mockManagedRecord()
    mockDaemonAnswers('0.12.12-dev')
    vi.mocked(fetchSelfCheck).mockResolvedValue({ ok: true, drift: [], reboot_required: ['display-pipe-wedged'] })

    const result = await checkDaemonRecord('p1')

    expect(result.rebootRequired).toEqual(['display-pipe-wedged'])
    expect(vi.mocked(updatePrinter)).toHaveBeenCalledWith('p1', expect.objectContaining({ rebootRequired: ['display-pipe-wedged'] }))
  })

  it('reads an absent key (a daemon too old to report it) as no reboot needed, never unknown', async () => {
    mockManagedRecord()
    mockDaemonAnswers('0.12.12-dev')

    const result = await checkDaemonRecord('p1')

    expect(result.rebootRequired).toEqual([])
  })
})
