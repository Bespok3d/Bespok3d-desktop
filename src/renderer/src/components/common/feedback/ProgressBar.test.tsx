// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { ProgressBar } from './ProgressBar'
import { Spinner } from './Spinner'

describe('ProgressBar', () => {
  it('is indeterminate with no percent', () => {
    render(<ProgressBar label="Installing" />)
    const bar = screen.getByRole('progressbar', { name: 'Installing' })
    expect(bar).toHaveAttribute('data-mode', 'indeterminate')
    expect(bar).not.toHaveAttribute('aria-valuenow')
  })

  it('is determinate with a percent, rounded for readers and exact for the fill', () => {
    render(<ProgressBar percent={41.6} label="Sending" />)
    const bar = screen.getByRole('progressbar', { name: 'Sending' })
    expect(bar).toHaveAttribute('data-mode', 'determinate')
    expect(bar).toHaveAttribute('aria-valuenow', '42')
    expect(bar.querySelector('.progress-fill')).toHaveStyle({ width: '41.6%' })
  })
})

describe('Spinner', () => {
  it('is a decorative spinner', () => {
    const { container } = render(<Spinner />)
    expect(container.querySelector('span.spinner')).toHaveAttribute('aria-hidden', 'true')
  })
})
