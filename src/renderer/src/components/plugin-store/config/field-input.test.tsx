// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { setup } from '../../../test/harness'
import type { PluginConfigField } from '../../../data/types'
import { FieldInput } from './field-input'

function field(type: string, extra: Partial<PluginConfigField> = {}): PluginConfigField {
  return { key: 'VALUE', label: 'Value', type, scope: 'global', ...extra } as PluginConfigField
}

function render(fieldUnderTest: PluginConfigField) {
  return setup(<FieldInput field={fieldUnderTest} value="" formValues={{}} onChange={vi.fn()} />)
}

describe('FieldInput kinds', () => {
  it('draws text as a plain input', () => {
    render(field('text', { placeholder: 'name' }))

    expect(screen.getByPlaceholderText('name')).toHaveClass('input')
    expect(screen.getByPlaceholderText('name')).not.toHaveClass('mono')
  })

  it('draws a number as a mono number input', () => {
    render(field('number', { placeholder: '80' }))

    expect(screen.getByPlaceholderText('80')).toHaveClass('input', 'mono')
    expect(screen.getByPlaceholderText('80')).toHaveAttribute('type', 'number')
  })

  it('draws an address as a mono input', () => {
    render(field('address', { placeholder: '192.0.2.5' }))

    expect(screen.getByPlaceholderText('192.0.2.5')).toHaveClass('input', 'mono')
  })

  it('draws a hostname as a mono input', () => {
    render(field('hostname', { placeholder: 'my-printer' }))

    expect(screen.getByPlaceholderText('my-printer')).toHaveClass('input', 'mono')
  })

  it('draws a url as a protocol picker beside a mono address', () => {
    const { container } = render(field('url', { placeholder: 'host:8000' }))

    expect(screen.getByRole('combobox')).toHaveClass('input')
    expect(screen.getByPlaceholderText('host:8000')).toHaveClass('input', 'mono')
    expect(container.querySelector('.config-url')).not.toBeNull()
  })

  it('draws a choice as a select with every option', () => {
    render(field('select', { options: ['auto', 'manual'] }))

    expect(screen.getByRole('combobox')).toHaveClass('input')
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['auto', 'manual'])
  })
})
