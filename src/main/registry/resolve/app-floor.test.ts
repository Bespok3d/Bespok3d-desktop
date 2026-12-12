// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { distinctNeedsNewerApp, needsNewerApp } from './app-floor'

const CAMERA = { name: 'camera', version: '2.0.0' }

describe('needsNewerApp', () => {
  it('offers an item that declares no app floor', () => {
    expect(needsNewerApp(CAMERA, '0.7.7')).toBeNull()
  })

  it('offers an item whose floor this app meets', () => {
    expect(needsNewerApp({ ...CAMERA, min_app_version: '0.7.7' }, '0.7.7')).toBeNull()
    expect(needsNewerApp({ ...CAMERA, min_app_version: '0.7.7' }, '0.8.0')).toBeNull()
  })

  it('holds back an item whose floor is above this app', () => {
    expect(needsNewerApp({ ...CAMERA, min_app_version: '0.7.8' }, '0.7.7'))
      .toEqual({ name: 'camera', version: '2.0.0', minAppVersion: '0.7.8' })
  })

  it('lets a prerelease meet its own release floor', () => {
    expect(needsNewerApp({ ...CAMERA, min_app_version: '0.7.8' }, '0.7.8-pre.1')).toBeNull()
  })

  it('ignores a floor that is not a written version', () => {
    expect(needsNewerApp({ ...CAMERA, min_app_version: 8 }, '0.7.7')).toBeNull()
    expect(needsNewerApp({ ...CAMERA, min_app_version: '  ' }, '0.7.7')).toBeNull()
  })

  it('holds nothing back when the running app is not named', () => {
    expect(needsNewerApp({ ...CAMERA, min_app_version: '9.0.0' }, null)).toBeNull()
  })
})

describe('distinctNeedsNewerApp', () => {
  it('counts the same item from two lists once', () => {
    const held = { name: 'camera', version: '2.0.0', minAppVersion: '0.7.8' }
    expect(distinctNeedsNewerApp([held, { ...held }, { ...held, version: '2.1.0' }])).toHaveLength(2)
  })
})
