// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { decodedRefusal, MISSING_SETTING_CODE } from '@bespok3d/contract'
import { describe, it, expect } from 'vitest'
import { DaemonHttpError } from './transport'
import { daemonGuardMessage } from './guard'
import { MALFORMED_PACKAGE_PREFIX } from '../store/malformed-package'
import { missingSettingMessage } from '../store/missing-setting'
import { PLACEMENT_REFUSED_PREFIX } from '../store/package-refused'

describe('daemonGuardMessage', () => {
  it('reads a required-service 409 into a line naming the missing service', () => {
    const error = new DaemonHttpError(409, { error: 'requirement', plugin_id: 'zerotier', missing: ['tun'] }, 'daemon 409')

    expect(decodedRefusal(String(daemonGuardMessage(error)))).toEqual({
      code: 'requirement', params: { services: ['tun'] }, message: 'Requires a plugin that provides: tun',
    })
  })

  it('joins several missing services', () => {
    const error = new DaemonHttpError(409, { error: 'requirement', missing: ['tun', 'spoolman'] }, 'daemon 409')

    expect(decodedRefusal(String(daemonGuardMessage(error)))?.params).toEqual({ services: ['tun', 'spoolman'] })
  })

})

describe('daemonGuardMessage for plugins that clash or depend on each other', () => {
  it('codes a conflict 409 with the plugins it clashes with', () => {
    const error = new DaemonHttpError(409, { error: 'conflict', conflicts: ['force-bed-mesh'] }, 'daemon 409')

    expect(decodedRefusal(String(daemonGuardMessage(error)))).toEqual({
      code: 'conflict', params: { plugins: ['force-bed-mesh'] }, message: 'Conflicts with installed plugin(s): force-bed-mesh',
    })
  })

  it('codes a dependents 409 with the plugins that still need it', () => {
    const error = new DaemonHttpError(409, { error: 'dependents', plugin_id: 'spoolman', dependents: ['camera'] }, 'daemon 409')

    expect(decodedRefusal(String(daemonGuardMessage(error)))).toEqual({
      code: 'dependents', params: { plugins: ['camera'] }, message: 'Still needed by: camera',
    })
  })

})

describe('daemonGuardMessage for a printer that cannot take it now', () => {
  it('codes a print-blocked 409 with the action tokens, so the window names the services in the user\'s language', () => {
    const error = new DaemonHttpError(409, { error: 'blocked', blocked_actions: ['restart-klipper', 'restart-display'] }, 'daemon 409')
    const refusal = decodedRefusal(String(daemonGuardMessage(error)))

    expect(refusal?.code).toBe('blocked')
    expect(refusal?.params).toEqual({ actions: ['restart-klipper', 'restart-display'] })
    expect(refusal?.message).toContain('Klipper, the screen')
  })

  it('encodes an integrity 409 as a malformed-package message carrying the reason token and offending paths', () => {
    const offending = 'files/site-packages/foo/__pycache__/bar.cpython-311.pyc'
    const error = new DaemonHttpError(409, { error: 'integrity', plugin_id: 'moonraker-notify', reason: 'undeclared_member', paths: [offending] }, 'daemon 409')
    const message = daemonGuardMessage(error)

    expect(message).toContain(MALFORMED_PACKAGE_PREFIX)
    expect(message).toContain('undeclared_member')
    expect(message).toContain(offending)
  })

  // The daemon relays which half is behind as a token and never as prose, so the sentence the user
  // reads has to be built here or he is shown a raw JSON body for a printer he can actually fix.
  it('names the half to update when the printer\'s two halves do not fit together', () => {
    const error = new DaemonHttpError(409, { error: 'incompatible_pair', side: 'jinni', required: '0.1.7', running: '0.1.5' }, 'daemon 409')
    const message = daemonGuardMessage(error)

    expect(message).toContain('adapter (jinni)')
    expect(message).toContain('0.1.5')
    expect(message).toContain('0.1.7')
    expect(message).toContain('Nothing was installed')
    expect(decodedRefusal(String(message))?.params).toEqual({ side: 'jinni', required: '0.1.7', running: '0.1.5' })
  })

  it('names a side it has never heard of rather than showing a blank instruction', () => {
    const error = new DaemonHttpError(409, { error: 'incompatible_pair', side: 'toolhead-firmware', required: '2.0', running: '1.0' }, 'daemon 409')

    expect(daemonGuardMessage(error)).toContain('toolhead-firmware')
  })

  it('returns null for a non-daemon error so it propagates', () => {
    expect(daemonGuardMessage(new Error('socket hang up'))).toBeNull()
  })
})

describe('daemonGuardMessage for a package the printer will not place', () => {
  it('marks a placement 409 as a placement refusal carrying the daemon\'s sentence', () => {
    const sentence = 'fake-camera has a broken list of printer-specific versions of its files, so it cannot be installed. Its maker needs to fix the plugin.'
    const error = new DaemonHttpError(409, { error: 'placement', message: sentence }, 'daemon 409')

    expect(daemonGuardMessage(error)).toBe(`${PLACEMENT_REFUSED_PREFIX}${sentence}`)
  })

  it('leaves a placement 409 with no sentence to the raw error rather than an empty reason', () => {
    const error = new DaemonHttpError(409, { error: 'placement', message: ' ' }, 'daemon 409')

    expect(daemonGuardMessage(error)).toBeNull()
  })
})

describe('daemonGuardMessage for a setting with no value', () => {
  it('encodes a missing-setting 409 with the names of the settings that have no value', () => {
    const error = new DaemonHttpError(409, { error: MISSING_SETTING_CODE, plugin_id: 'panda-breath', missing: ['PANDA_HOST'] }, 'daemon 409')

    expect(daemonGuardMessage(error)).toBe(missingSettingMessage(['PANDA_HOST']))
  })
})
