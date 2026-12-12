// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { adapterMetadataOf } from '@bespok3d/contract/adapter-sdk'
import en from '../../../i18n/locales/en.json'
import * as appStepIds from '../../../../../main/adapters/step-ids'
import { adapterDescriptionKey } from '../../../../../main/adapters/adapter-package.test.helpers'
import { ADAPTER_CONTRACT_SECTIONS, STEP_ID_FIELDS } from './adapter-contract-fields'

const ADAPTER_KEY_PREFIX = 'adapter.'
const OPTIONAL_ADAPTER_KEYS = ['icon']

function contractLocaleKeys(): string[] {
  return ADAPTER_CONTRACT_SECTIONS.flatMap((section) => [section.titleKey, ...section.fields.map((contractField) => contractField.descriptionKey)])
}

function listedStepIds(): string[] {
  return STEP_ID_FIELDS.map((contractField) => contractField.field)
}

function listedAdapterKeys(): string[] {
  const listedFieldNames = ADAPTER_CONTRACT_SECTIONS.flatMap((section) => section.fields).map((contractField) => contractField.field)

  return listedFieldNames.filter((fieldName) => fieldName.startsWith(ADAPTER_KEY_PREFIX)).map((fieldName) => fieldName.slice(ADAPTER_KEY_PREFIX.length))
}

function stepIdsTheAppRuns(): string[] {
  const stepIdsModuleExports: unknown[] = Object.values(appStepIds)

  return stepIdsModuleExports.filter((exported): exported is string => typeof exported === 'string')
}

describe('ADAPTER_CONTRACT_SECTIONS', () => {
  it('lists exactly the step ids the app runs by name', () => {
    expect([...listedStepIds()].sort()).toEqual([...stepIdsTheAppRuns()].sort())
  })

  it('lists exactly the keys of an adapter key the SDK accepts', () => {
    const acceptedAdapterKey = adapterDescriptionKey()
    expect(adapterMetadataOf(acceptedAdapterKey)).not.toBeNull()
    expect([...listedAdapterKeys()].sort()).toEqual([...Object.keys(acceptedAdapterKey), ...OPTIONAL_ADAPTER_KEYS].sort())
  })

  it('has an English string for every section title and field description', () => {
    const missingKeys = contractLocaleKeys().filter((localeKey) => !(localeKey in en))
    expect(missingKeys).toEqual([])
  })
})
