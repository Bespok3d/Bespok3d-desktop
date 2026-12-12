// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { beforeEach, describe, it, expect, vi } from 'vitest'
import type { SshSession } from '../ssh'

vi.mock('../adapter-sandbox', () => import('../adapters/adapter-run.test.helpers'))
vi.mock('../ssh', () => import('../adapters/adapter-run.test.helpers'))

import { installedJinniFingerprint, installedJinniVersion, refreshKeptDaemon } from './kept-daemon'
import { fakeSessions, resetAdapterRunFakes, stepIdsRun, fakeSandboxes } from '../adapters/adapter-run.test.helpers'
import { openedAdapterFixture } from '../adapters/adapter-package.test.helpers'
import { openFakeRun, printerFileSays } from '../adapters/fake-run.test.helpers'

const PRINTER_BESPOK3D_ROOT = '/opt/bespok3d-example'
const FIXTURE_JINNI_VERSION_FILE = '/opt/acme/b3d/var/lib/daemon/version.json'
const FIXTURE_JINNI_MANIFEST = '/opt/acme/b3d/var/lib/daemon/manifests/bespok3d-jinni-acme.json'
// The fixture adapter offers jinni 0.4.0, the build its own package fingerprint names.
const OFFERED_JINNI_FINGERPRINT = openedAdapterFixture().fingerprint
const OTHER_JINNI_FINGERPRINT = 'cd'.repeat(32)
const BOTH_STEPS = ['deploy-jinni', 'refresh-daemon-venv']

beforeEach(() => {
  resetAdapterRunFakes()
})

function printerWhoseJinniFileSays(versionFileText: string, keptManifestText = ''): SshSession {
  function catOf(command: string): string {
    return command.includes('/manifests/') ? keptManifestText : versionFileText
  }

  return { exec: vi.fn(async (command: string) => catOf(command)) } as unknown as SshSession
}

function keptManifestWith(fingerprint: string): string {
  return JSON.stringify({ name: 'bespok3d-jinni-acme', version: '0.4.0', fingerprint })
}

function printerHasJinni(version: string, fingerprint = ''): void {
  printerFileSays(FIXTURE_JINNI_VERSION_FILE, version && `{"jinni_version": "${version}"}`)
  printerFileSays(FIXTURE_JINNI_MANIFEST, fingerprint && keptManifestWith(fingerprint))
}

async function refreshWith(stepIds: string[]): Promise<string[]> {
  await refreshKeptDaemon(await openFakeRun(stepIds), vi.fn())

  return stepIdsRun()
}

describe('the jinni the printer has on its disk', () => {
  it('is the version its version file names, read under the bespok3d folder the adapter names', async () => {
    var printer = printerWhoseJinniFileSays('{\n  "jinni_version": "0.1.12"\n}\n')

    await expect(installedJinniVersion(printer, PRINTER_BESPOK3D_ROOT)).resolves.toBe('0.1.12')
    expect(printer.exec).toHaveBeenCalledWith(expect.stringContaining('/opt/bespok3d-example/var/lib/daemon/version.json'))
  })

  it('is none when the printer has no jinni files', async () => {
    await expect(installedJinniVersion(printerWhoseJinniFileSays(''), PRINTER_BESPOK3D_ROOT)).resolves.toBeNull()
  })

  it('carries the fingerprint its kept signed manifest names, read under the bespok3d folder', async () => {
    var printer = printerWhoseJinniFileSays('', keptManifestWith(OTHER_JINNI_FINGERPRINT))

    await expect(installedJinniFingerprint(printer, PRINTER_BESPOK3D_ROOT, 'bespok3d-jinni-acme')).resolves.toBe(OTHER_JINNI_FINGERPRINT)
    expect(printer.exec).toHaveBeenCalledWith(expect.stringContaining('/opt/bespok3d-example/var/lib/daemon/manifests/bespok3d-jinni-acme.json'))
  })

  it.each(['', '{torn', '{"version": "0.4.0"}'])('carries no fingerprint when the kept manifest reads %j', async (keptManifestText) => {
    await expect(installedJinniFingerprint(printerWhoseJinniFileSays('', keptManifestText), PRINTER_BESPOK3D_ROOT, 'bespok3d-jinni-acme')).resolves.toBeNull()
  })
})

describe('a kept daemon whose jinni build differs', () => {
  it('gets the jinni the adapter package carries when the printer runs another build of the same version', async () => {
    printerHasJinni('0.4.0', OTHER_JINNI_FINGERPRINT)

    expect(await refreshWith(['deploy-jinni'])).toEqual(['deploy-jinni'])
  })

  it('keeps the jinni it runs when that build is the one the adapter package carries', async () => {
    printerHasJinni('0.4.0', OFFERED_JINNI_FINGERPRINT)

    expect(await refreshWith(['deploy-jinni'])).toEqual([])
  })

  it('never sends an older jinni over a newer release, whatever its fingerprint', async () => {
    printerHasJinni('0.4.1', OTHER_JINNI_FINGERPRINT)

    expect(await refreshWith(['deploy-jinni'])).toEqual([])
  })
})

describe('a newer daemon the printer keeps', () => {
  it.each(['0.3.9', ''])('gets the jinni the adapter carries when the printer has %s, sending only what changed', async (installedJinni) => {
    printerHasJinni(installedJinni)
    await refreshWith(['deploy-jinni'])

    expect(fakeSandboxes[0].stepsRun).toEqual([{ stepId: 'deploy-jinni', ctx: expect.objectContaining({ sendChangedFilesOnly: true }) }])
  })

  it.each(['0.4.0', '0.4.1'])('keeps jinni %s, the same as or newer than the one the adapter carries', async (installedJinni) => {
    printerHasJinni(installedJinni)

    expect(await refreshWith(['deploy-jinni'])).toEqual([])
  })

  it('has the packages it needs installed from the files it brought', async () => {
    printerHasJinni('0.4.0', OFFERED_JINNI_FINGERPRINT)

    expect(await refreshWith(BOTH_STEPS)).toEqual(['refresh-daemon-venv'])
  })

  it('sends only the changed jinni files, then installs the packages in full', async () => {
    printerHasJinni('0.3.9')
    await refreshWith(BOTH_STEPS)

    expect(fakeSandboxes[0].stepsRun).toEqual([
      { stepId: 'deploy-jinni', ctx: expect.objectContaining({ sendChangedFilesOnly: true }) },
      { stepId: 'refresh-daemon-venv', ctx: expect.not.objectContaining({ sendChangedFilesOnly: expect.anything() }) },
    ])
  })

  it('is left alone by an adapter that has neither step', async () => {
    expect(await refreshWith([])).toEqual([])
    expect(fakeSessions).toHaveLength(1)
  })
})
