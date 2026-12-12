// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { adapterMetadataOf, unservedStepId } from './adapter-metadata'
import { adapterDescriptionKey } from './adapter-package.test.helpers'

describe('adapterMetadataOf', () => {
  it('reads every field of the adapter key into the app shape', () => {
    const metadata = adapterMetadataOf({ ...adapterDescriptionKey(), icon: 'data:image/png;base64,AA' })

    expect(metadata).toEqual({
      vendor: 'Acme',
      description: 'An Acme printer',
      icon: 'data:image/png;base64,AA',
      restartSeconds: 42,
      defaults: { sshUser: 'root', sshPort: 22, sshPasswordHint: 'acme', runtimeUser: 'lava' },
      envVars: [{ name: 'BESPOK3D', value: '/opt/acme/b3d', description: 'Workspace root' }],
      jinniPackage: 'bespok3d-jinni-acme',
      jinniVersion: '0.4.0',
      workspaceRoot: '/opt/acme/b3d',
      daemonLog: '/opt/acme/b3d/logs/daemon.log',
      steps: ['preflight', 'verify', 'remove-boot-hook', 'start-daemon', 'remove-files', 'power-cycle'].map((stepId) => ({ id: stepId, label: `Label ${stepId}`, detail: `Detail ${stepId}` })),
      enrollSteps: ['preflight', 'verify'],
      lifecycle: { deactivate: ['remove-boot-hook'], reactivate: ['start-daemon'], remove: ['remove-files'], reboot: ['power-cycle'] },
    })
  })

  it('leaves the icon out when the package names none', () => {
    expect(adapterMetadataOf(adapterDescriptionKey())?.icon).toBeUndefined()
  })

  it.each([
    ['a missing restart time', { restart_seconds: undefined }],
    ['a restart time that is not a number', { restart_seconds: '42' }],
    ['a malformed env var', { env_vars: [{ name: 'X' }] }],
    ['a step without a label', { steps: [{ id: 'preflight', detail: '' }] }],
    ['a lifecycle job that is not a list', { lifecycle: { deactivate: 'remove-boot-hook', reactivate: [], remove: [], reboot: [] } }],
    ['a missing daemon log path', { daemon_log: undefined }],
  ])('reads nothing from a key with %s', (_case, override) => {
    expect(adapterMetadataOf({ ...adapterDescriptionKey(), ...override })).toBeNull()
  })

  it('reads nothing from a key that is not an object', () => {
    expect(adapterMetadataOf('snapmaker')).toBeNull()
  })
})

describe('unservedStepId', () => {
  it('finds no unserved step when every job names served steps', () => {
    const metadata = adapterMetadataOf(adapterDescriptionKey())

    expect(metadata && unservedStepId(metadata)).toBeUndefined()
  })

  it('names an enroll step the client does not serve', () => {
    const metadata = adapterMetadataOf({ ...adapterDescriptionKey(), enroll_steps: ['preflight', 'flash-firmware'] })

    expect(metadata && unservedStepId(metadata)).toBe('flash-firmware')
  })
})
