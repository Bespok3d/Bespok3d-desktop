// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { setup } from '../../../test/harness'
import type { PluginConfigField } from '../../../data/types'
import { ScopeControl } from './scope-control'
import { ScopeSwitch } from './scope-switch'

const field: PluginConfigField = { key: 'SERVER', label: 'Server', type: 'text', scope: 'global' }

describe('ScopeSwitch', () => {
  it('shows This printer and All printers with the chosen one active', () => {
    setup(<ScopeSwitch field={field} scope="printer" onScopeChange={vi.fn()} />)

    expect(screen.getByRole('group', { name: 'Applies to' })).toHaveClass('seg', 'seg-sm')
    expect(screen.getByRole('button', { name: 'This printer' })).toHaveClass('seg-btn', 'active')
    expect(screen.getByRole('button', { name: 'All printers' })).not.toHaveClass('active')
  })

  it('reports the field key and the choice picked', async () => {
    var onScopeChange = vi.fn()
    var { user } = setup(<ScopeSwitch field={field} scope="printer" onScopeChange={onScopeChange} />)

    await user.click(screen.getByRole('button', { name: 'All printers' }))

    expect(onScopeChange).toHaveBeenCalledWith('SERVER', 'global')
  })

  it('disables a choice that cannot be made', () => {
    setup(<ScopeSwitch field={field} scope="global" disabledChoice="printer" onScopeChange={vi.fn()} />)

    expect(screen.getByRole('button', { name: 'This printer' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'All printers' })).toBeEnabled()
  })
})

describe('ScopeControl', () => {
  it('says nothing extra while the choice matches the manifest hint', () => {
    const { container } = setup(<ScopeControl field={field} scope="global" onScopeChange={vi.fn()} />)

    expect(container.querySelector('.ink-3')).toBeNull()
  })

  it('names what the next save does when the choice differs, and shows the caller note', () => {
    const { container } = setup(<ScopeControl field={field} scope="printer" note="Chosen for the batch" onScopeChange={vi.fn()} />)

    expect(container.querySelectorAll('.ink-3')).toHaveLength(2)
    expect(container.querySelectorAll('.ink-3')[1]).toHaveTextContent('Chosen for the batch')
  })
})
