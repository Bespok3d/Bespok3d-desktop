// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { screen } from '@testing-library/react'
import { setup } from '../../../test/harness'
import { Disclosure } from './Disclosure'

describe('Disclosure', () => {
  it('keeps its content hidden until the label is pressed, and hides it again', async () => {
    const { user } = setup(<Disclosure label="Technical details"><pre>raw words</pre></Disclosure>)
    const toggle = screen.getByRole('button', { name: 'Technical details' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('raw words')).toBeNull()
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('raw words')).toBeInTheDocument()
    await user.click(toggle)
    expect(screen.queryByText('raw words')).toBeNull()
  })
})
