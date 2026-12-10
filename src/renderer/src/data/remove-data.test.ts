// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { printerCanRemoveData } from './remove-data'

describe('printerCanRemoveData', () => {
  it('offers the choice from daemon 0.16.0 and jinni 0.3.0, development builds included', () => {
    expect(printerCanRemoveData({ daemonVersion: '0.16.0', jinniVersion: '0.3.0' })).toBe(true)
    expect(printerCanRemoveData({ daemonVersion: '0.16.0-pre', jinniVersion: '0.3.0-pre' })).toBe(true)
  })

  it('does not offer it when either half is too old, since the data would quietly stay', () => {
    expect(printerCanRemoveData({ daemonVersion: '0.15.0', jinniVersion: '0.3.0' })).toBe(false)
    expect(printerCanRemoveData({ daemonVersion: '0.16.0', jinniVersion: '0.2.0' })).toBe(false)
  })

  it('does not offer it while a version is not known yet', () => {
    expect(printerCanRemoveData({ daemonVersion: '0.16.0' })).toBe(false)
    expect(printerCanRemoveData({ jinniVersion: '0.3.0' })).toBe(false)
  })
})
