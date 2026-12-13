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

// A manifest may write a config default or a switch's on and off values as a number or true/false;
// the form holds and saves text, so each reaches it as the text the printer stores.
describe('settingFields config values', () => {
  it('writes a number or true/false config default as text', () => {
    const [hostField, enabledField] = settingFields([{ ...HOST_FIELD, default: 5 }, { key: 'ENABLED', label: 'Enabled', type: 'toggle', default: true }], undefined) ?? []

    expect(hostField.default).toBe('5')
    expect(enabledField.default).toBe('true')
  })

  it('writes a switch whose on and off values are numbers as text', () => {
    const [field] = settingFields([{ key: 'FREEZE_RECOVERY', label: 'Wake a frozen camera', type: 'toggle', onValue: 1, offValue: 0 }], undefined) ?? []

    expect(field.onValue).toBe('1')
    expect(field.offValue).toBe('0')
  })
})

describe('settingFields defaults, as main sends them', () => {
  it('starts a config field from its variable default, which main and the daemon apply over the config one', () => {
    const [field] = settingFields([{ ...HOST_FIELD, default: 'box.local' }], [{ name: 'PANDA_HOST', default: '' }]) ?? []

    expect(field.default).toBe('')
  })

  it('lets the config field default stand when the variable default is null, as the printer reads it', () => {
    const nullDefault = [{ name: 'PANDA_HOST', default: null }]

    expect(settingFields([{ ...HOST_FIELD, default: 'box.local' }], nullDefault)?.[0].default).toBe('box.local')
    expect(settingFields(undefined, nullDefault)?.[0].default).toBeUndefined()
  })

  it('reads a list default as no default, on the variable and on the config entry, as the printer reads it', () => {
    const listDefault = [{ name: 'PANDA_HOST', default: ['a', 'b'] }] as unknown as { name: string }[]

    expect(settingFields([{ ...HOST_FIELD, default: 'box.local' }], listDefault)?.[0].default).toBe('box.local')
    expect(settingFields([{ ...HOST_FIELD, default: ['a', 'b'] as unknown as string }], undefined)?.[0]).not.toHaveProperty('default')
  })

  it('reads a null config default as no default', () => {
    const [field] = settingFields([{ ...HOST_FIELD, default: null }], undefined) ?? []

    expect(field).not.toHaveProperty('default')
  })
})

describe('settingFields required marks, as the printer reads them', () => {
  it('asks for a setting marked required with the text "true", on the config entry and on the variable', () => {
    expect(settingFields(undefined, [{ name: 'PANDA_HOST', required: 'true' }])?.[0].required).toBe(true)
    expect(settingFields([{ ...HOST_FIELD, required: 'true' }], undefined)?.[0].required).toBe(true)
    expect(settingFields([HOST_FIELD], [{ name: 'PANDA_HOST', required: 'true' }])?.[0].required).toBe(true)
  })

  it('leaves a setting marked required false optional, on the config entry and on the variable', () => {
    expect(settingFields(undefined, [{ name: 'PANDA_HOST', required: false }])?.[0]).not.toHaveProperty('required')
    expect(settingFields([{ ...HOST_FIELD, required: false }], undefined)?.[0]).not.toHaveProperty('required')
  })
})

describe('settingFields with a malformed variable', () => {
  it('drops a variable with no name, so no nameless field reaches the form', () => {
    const unnamed = [{ description: 'no name' }, { name: '  ' }] as unknown as { name: string }[]

    expect(settingFields([HOST_FIELD], unnamed)).toEqual(settingFields([HOST_FIELD], undefined))
    expect(settingFields(undefined, unnamed)).toBeUndefined()
  })
})
