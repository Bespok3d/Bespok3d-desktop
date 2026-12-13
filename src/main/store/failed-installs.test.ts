// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import type { PluginRecoveryResult } from '@bespok3d/contract'
import type { PrinterRecord } from '../printers'
import { DependencyDidNotInstall, failedLogsAfter, refusalSentence, refusedAttempt, waitingOnDependencyReason } from './failed-installs'
import { failedDependencyId } from './dependency-failed'
import { PackageRefusedError, PLACEMENT_REFUSED_PREFIX } from './package-refused'
import { missingSettingMessage } from './missing-setting'

const ATTEMPTED_AT = 1_750_000_000_000

function printerWith(failedInstallLogs: PrinterRecord['failedInstallLogs']): PrinterRecord {
  return { id: 'printer-1', failedInstallLogs } as PrinterRecord
}

function daemonFailure(pluginId: string): PluginRecoveryResult {
  return {
    pluginId,
    ok: false,
    skipped: false,
    reason: 'the plugin service did not come up',
    log: [{ id: 'apply', label: 'Apply', ok: false, items: [{ label: 'start service', ok: false, output: 'exit 1' }] }],
  }
}

describe('refusalSentence', () => {
  it('shows a refusal without the marker the renderer uses to spot one', () => {
    expect(refusalSentence(new PackageRefusedError('the package served for "camera" contains plugin "spoolman" instead'))).toBe(
      'the package served for "camera" contains plugin "spoolman" instead',
    )
  })

  it('shows a placement refusal without its marker', () => {
    expect(refusalSentence(new Error(`${PLACEMENT_REFUSED_PREFIX}curl-a has a broken list of printer-specific versions of its files.`))).toBe(
      'curl-a has a broken list of printer-specific versions of its files.',
    )
  })

  it('names the settings with no value, not the marker that carries them', () => {
    expect(refusalSentence(new Error(missingSettingMessage(['SPOOLMAN_SERVER', 'TOKEN'])))).toBe('Needs a value for: SPOOLMAN_SERVER, TOKEN')
  })

  it('strips a marker that does not open the message, so no marker reaches the failed-install list', () => {
    const sentence = 'curl-a needs a printer path this printer does not have.'
    expect(refusalSentence(new Error(`Error invoking remote method 'store:install': Error: ${PLACEMENT_REFUSED_PREFIX}${sentence}`))).toBe(sentence)
    expect(refusalSentence(new DependencyDidNotInstall('curl-a', new Error(`${PLACEMENT_REFUSED_PREFIX}${sentence}`)))).toBe(sentence)
  })

  it('leaves an ordinary failure alone', () => {
    expect(refusalSentence(new Error('ghost-plugin is not in any plugin list'))).toBe('ghost-plugin is not in any plugin list')
  })
})

describe('what the printer keeps about a plugin that did not install', () => {
  it('keeps the phases the printer reached, so the user sees where it gave up', () => {
    const kept = failedLogsAfter(printerWith(undefined), [daemonFailure('camera')], [], ATTEMPTED_AT)
    expect(kept.camera.ok).toBe(false)
    expect(kept.camera.timestamp).toBe(ATTEMPTED_AT)
    expect(kept.camera.phases[0].items[0].label).toBe('start service')
  })

  it('keeps the reason as the whole attempt when the package never left this computer', () => {
    const refused = refusedAttempt('camera', 'the package served for "camera" contains plugin "spoolman" instead')
    const kept = failedLogsAfter(printerWith(undefined), [refused], [], ATTEMPTED_AT)
    expect(kept.camera.phases.map((phase) => phase.label)).toEqual(['Package check'])
    expect(kept.camera.phases[0].items[0].output).toMatch(/contains plugin "spoolman"/)
  })

  it('keeps an older failure for a plugin this attempt did not touch', () => {
    const before = failedLogsAfter(printerWith(undefined), [daemonFailure('camera')], [], ATTEMPTED_AT)
    const after = failedLogsAfter(printerWith(before), [refusedAttempt('spoolman', 'refused')], [], ATTEMPTED_AT + 1)
    expect(Object.keys(after).sort()).toEqual(['camera', 'spoolman'])
  })

  it('replaces the older failure of a plugin that failed again', () => {
    const before = failedLogsAfter(printerWith(undefined), [refusedAttempt('camera', 'first reason')], [], ATTEMPTED_AT)
    const after = failedLogsAfter(printerWith(before), [refusedAttempt('camera', 'second reason')], [], ATTEMPTED_AT + 1)
    expect(after.camera.phases[0].items[0].output).toBe('second reason')
  })

  it('drops the failure once that plugin is on the printer', () => {
    const before = failedLogsAfter(printerWith(undefined), [refusedAttempt('camera', 'refused')], [], ATTEMPTED_AT)
    expect(failedLogsAfter(printerWith(before), [], ['camera'], ATTEMPTED_AT + 1)).toEqual({})
  })
})

describe('a dependency that did not install', () => {
  it('names the dependency in the message, for the window that only receives the message', () => {
    const stopped = new DependencyDidNotInstall('spoolman', new Error('the printer did not answer'))
    expect(failedDependencyId(stopped.message)).toBe('spoolman')
    expect(stopped.message).toContain('the printer did not answer')
  })

  it('names nothing for a plugin that failed for its own reason', () => {
    expect(failedDependencyId('the printer did not answer')).toBeNull()
  })
})

// A plugin whose dependency the catalog does not name still waited on one; the sentence says so without
// naming a plugin it does not know.
describe('why a plugin waiting on a dependency did not install', () => {
  it('never names the dependency "undefined" when it does not know which one', () => {
    expect(waitingOnDependencyReason(undefined)).not.toContain('undefined')
  })

  it('names the dependency it knows', () => {
    expect(waitingOnDependencyReason('print-prefs-core')).toContain('"print-prefs-core"')
  })
})
