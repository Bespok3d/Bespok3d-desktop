// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { openedAdapterFixture } from './adapter-package.test.helpers'

var catalogue: typeof import('./catalogue')

// The catalogue is module state; a fresh module per test keeps one test's adapters out of the next.
beforeEach(async () => {
  vi.resetModules()
  catalogue = await import('./catalogue')
})

describe('adapter catalogue', () => {
  it('knows nothing about an adapter no copy described', () => {
    expect(catalogue.getAdapter('never-seen')).toBeUndefined()
    expect(catalogue.serializeAdapter(catalogue.getAdapter('never-seen'))).toBeNull()
  })

  it('describes an adapter from its proved package, the jinni offer included', () => {
    catalogue.rememberAdapter(openedAdapterFixture('acme-printer', '1.0.0'))

    expect(catalogue.getAdapter('acme-printer')).toMatchObject({
      id: 'acme-printer',
      title: 'Title of acme-printer',
      vendor: 'Acme',
      version: '1.0.0',
      jinniVersion: '0.4.0',
      jinniPackage: 'bespok3d-jinni-acme',
      jinniFingerprint: 'fingerprint-of-acme-printer-1.0.0',
      restartSeconds: 42,
      defaults: { sshUser: 'root', sshPort: 22, sshPasswordHint: 'acme', runtimeUser: 'lava' },
      workspaceRoot: '/opt/acme/b3d',
    })
  })

  it('lists the enroll steps in enroll order, with their labels', () => {
    catalogue.rememberAdapter(openedAdapterFixture('acme-printer', '1.0.0'))

    expect(catalogue.getAdapter('acme-printer')?.enrollSteps).toEqual([
      { id: 'preflight', label: 'Label preflight', detail: 'Detail preflight' },
      { id: 'verify', label: 'Label verify', detail: 'Detail verify' },
    ])
  })

  it('replaces an entry with the copy a job proved last', () => {
    catalogue.rememberAdapter(openedAdapterFixture('acme-printer', '1.0.0'))
    catalogue.rememberAdapter(openedAdapterFixture('acme-printer', '1.1.0'))
    catalogue.rememberAdapter(openedAdapterFixture('other-printer', '2.0.0'))

    expect(catalogue.listAdapters().map((adapter) => [adapter.id, adapter.version])).toEqual([['acme-printer', '1.1.0'], ['other-printer', '2.0.0']])
  })

  it('keeps the workspace path off the wire', () => {
    catalogue.rememberAdapter(openedAdapterFixture('acme-printer', '1.0.0'))

    expect(catalogue.serializeAdapter(catalogue.getAdapter('acme-printer'))).not.toHaveProperty('workspaceRoot')
  })
})
