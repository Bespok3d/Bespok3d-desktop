// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { settingFields } from './setting-fields'

const API_KEY_VARIABLE = { name: 'SIMPLYPRINT_API_KEY', description: 'The key SimplyPrint gave you.', required: false, default: 'none', secret: true }
const HOST_FIELD = { key: 'PANDA_HOST', label: 'Panda Breath address', type: 'text' as const }

describe('settingFields', () => {
  it('leaves a plugin with no settings without a form', () => {
    expect(settingFields(undefined, undefined)).toBeUndefined()
    expect(settingFields(undefined, [])).toBeUndefined()
  })

  it('asks for a variable that has no config entry, as a text field with its description', () => {
    expect(settingFields(undefined, [API_KEY_VARIABLE])).toEqual([
      { key: 'SIMPLYPRINT_API_KEY', label: 'SIMPLYPRINT_API_KEY', type: 'text', scope: 'global', default: 'none', hint: 'The key SimplyPrint gave you.', secret: true },
    ])
  })

  it('makes a config field required when the printer requires its variable', () => {
    const [field] = settingFields([HOST_FIELD], [{ name: 'PANDA_HOST', required: true }]) ?? []

    expect(field.required).toBe(true)
  })

  it('masks a config field whose variable is secret', () => {
    const [field] = settingFields([HOST_FIELD], [{ name: 'PANDA_HOST', secret: true }]) ?? []

    expect(field.secret).toBe(true)
  })

  it('asks a variable once when a config entry already asks it', () => {
    const fields = settingFields([HOST_FIELD], [{ name: 'PANDA_HOST', required: true }]) ?? []

    expect(fields.map((field) => field.key)).toEqual(['PANDA_HOST'])
  })

  it('keeps a config field as declared when no variable names it', () => {
    const [field] = settingFields([HOST_FIELD], [API_KEY_VARIABLE]) ?? []

    expect(field).toEqual({ ...HOST_FIELD, type: 'address', scope: 'global' })
  })

  it('explains a config field with its variable description when it has no help line of its own', () => {
    const [field] = settingFields([HOST_FIELD], [{ name: 'PANDA_HOST', description: 'Where the Panda Breath answers.' }]) ?? []

    expect(field.hint).toBe('Where the Panda Breath answers.')
  })

  it('keeps the help line a config field already has', () => {
    const [field] = settingFields([{ ...HOST_FIELD, hint: 'The box address.' }], [{ name: 'PANDA_HOST', description: 'Where the Panda Breath answers.' }]) ?? []

    expect(field.hint).toBe('The box address.')
  })

  it('writes a variable default as the text the printer stores', () => {
    const [field] = settingFields(undefined, [{ name: 'ENABLED', default: true }]) ?? []

    expect(field.default).toBe('true')
  })
})

describe('settingFields defaults, as main sends them', () => {
  it('starts a config field from its variable default, which main and the daemon apply over the config one', () => {
    const [field] = settingFields([{ ...HOST_FIELD, default: 'box.local' }], [{ name: 'PANDA_HOST', default: '' }]) ?? []

    expect(field.default).toBe('')
  })

  it('writes a null variable default as an empty value, not the word null', () => {
    const nullDefault = [{ name: 'PANDA_HOST', default: null }] as unknown as { name: string }[]

    expect(settingFields(undefined, nullDefault)?.[0].default).toBe('')
    expect(settingFields([HOST_FIELD], nullDefault)?.[0].default).toBe('')
  })
})

describe('settingFields with a malformed variable', () => {
  it('drops a variable with no name, so no nameless field reaches the form', () => {
    const unnamed = [{ description: 'no name' }, { name: '  ' }] as unknown as { name: string }[]

    expect(settingFields([HOST_FIELD], unnamed)).toEqual(settingFields([HOST_FIELD], undefined))
    expect(settingFields(undefined, unnamed)).toBeUndefined()
  })
})
