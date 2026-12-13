// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
// @ts-expect-error - gate detector, plain JS with no type declarations
import { translatesText } from './i18n-coverage.mjs'

describe('i18n coverage: what counts as a component that translates', () => {
  it('counts a component that calls t itself', () => {
    expect(translatesText(`return <p>{t('install.title')}</p>`)).toBe(true)
  })

  it('counts a component that hands the localizer\'s t to a text helper', () => {
    expect(translatesText(`const { t } = useI18n()\nreturn <Phase label={phaseName(t, phase.id, phase.label)} />`)).toBe(true)
  })

  it('counts a component that takes t with other things from the localizer', () => {
    expect(translatesText(`const { t, setLocale } = useI18n()\nreturn <Picker label={localeLabel(t)} />`)).toBe(true)
  })

  it('does not count a variable that is only called t, handed to a helper', () => {
    expect(translatesText(`return <ul>{tools.map((t) => <li key={t.id}>{toolLabel(t, 'Tool')}</li>)}</ul>`)).toBe(false)
  })

  it('does not count a component with no t at all', () => {
    expect(translatesText(`return <p>Sending to printer</p>`)).toBe(false)
  })
})
