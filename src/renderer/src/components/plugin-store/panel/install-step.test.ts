// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The user is shown every setting before a plugin goes to the printer, and on an installed plugin only
// the settings a newer version added: the ones its last install already sent were seen then.
import { describe, it, expect } from 'vitest'
import { makePlugin, makeSource } from '../../../test/fixtures'
import type { PluginConfigField } from '../../../data/types'
import { installStep } from './install-step'
import { unseenSettings } from '../config/values'

const HOST_FIELD: PluginConfigField = { key: 'HOST', label: 'Host', type: 'address', scope: 'printer', required: true }
const TOKEN_FIELD: PluginConfigField = { key: 'TOKEN', label: 'Token', type: 'text', scope: 'global', secret: true, default: '' }
const NOTE_FIELD: PluginConfigField = { key: 'NOTE', label: 'Note', type: 'text', scope: 'global' }
const FIXED_FIELD: PluginConfigField = { key: 'MODE', label: 'Mode', type: 'text', scope: 'global', userEditable: false }

describe('the settings the user has not seen', () => {
  it('counts every setting the user can set on a fresh install', () => {
    expect(unseenSettings([HOST_FIELD, TOKEN_FIELD, FIXED_FIELD], false)).toEqual([HOST_FIELD, TOKEN_FIELD])
  })

  it('counts only the settings the installed version does not know', () => {
    expect(unseenSettings([HOST_FIELD, TOKEN_FIELD, NOTE_FIELD], true, { vars: { HOST: 'panda.local' }, declared_settings: ['HOST'] })).toEqual([TOKEN_FIELD, NOTE_FIELD])
  })

  it('does not count a setting the installed version knows, even one the user never typed', () => {
    expect(unseenSettings([HOST_FIELD, NOTE_FIELD], true, { vars: { HOST: 'panda.local' }, declared_settings: ['HOST', 'NOTE'] })).toEqual([])
  })

  it('counts only the settings the last install did not send when the printer does not say which it knows', () => {
    expect(unseenSettings([HOST_FIELD, TOKEN_FIELD], true, { vars: { HOST: 'panda.local' } })).toEqual([TOKEN_FIELD])
  })

  it('falls back to the values held when the printer cannot read the installed version', () => {
    expect(unseenSettings([HOST_FIELD, TOKEN_FIELD], true, { vars: { HOST: 'panda.local' }, declared_settings: null })).toEqual([TOKEN_FIELD])
  })

  it('does not count an optional setting with no default when the printer does not say which it knows', () => {
    expect(unseenSettings([HOST_FIELD, NOTE_FIELD], true, { vars: { HOST: 'panda.local' } })).toEqual([])
  })

  it('counts nothing on an installed plugin when the printer cannot say what it holds', () => {
    expect(unseenSettings([HOST_FIELD, TOKEN_FIELD], true, undefined)).toEqual([])
  })

  it('counts nothing for a plugin with no settings', () => {
    expect(unseenSettings(undefined, false)).toEqual([])
  })
})

describe('where an Install click goes', () => {
  const singleSource = makePlugin({ id: 'demo' })
  const twoSources = makePlugin({ id: 'demo', sources: [makeSource(), makeSource({ registryUrl: 'github:other/index.json' })] })

  it('opens the Config tab first when there are settings the user has not seen', () => {
    expect(installStep(singleSource, ['overview'], true)).toBe('config')
  })

  it('installs once the Config tab has been opened', () => {
    expect(installStep(singleSource, ['overview', 'config'], true)).toBe('install')
  })

  it('installs straight away when every setting was seen', () => {
    expect(installStep(singleSource, ['overview'], false)).toBe('install')
  })

  it('opens the Versions picker before the Config tab, and each only once', () => {
    expect(installStep(twoSources, ['overview'], true)).toBe('versions')
    expect(installStep(twoSources, ['overview', 'versions'], true)).toBe('config')
    expect(installStep(twoSources, ['overview', 'versions', 'config', 'overview'], true)).toBe('install')
  })
})
