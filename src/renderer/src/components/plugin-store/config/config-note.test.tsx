// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { setup } from '../../../test/harness'
import { ConfigNote } from './config-note'

describe('ConfigNote', () => {
  it('marks a warning with the tone and an alert icon', () => {
    const { container } = setup(<ConfigNote tone="warn">Cannot be reached</ConfigNote>)

    expect(container.querySelector('.inline-note')).toHaveAttribute('data-tone', 'warn')
    expect(container.querySelector('.inline-note svg')).not.toBeNull()
    expect(container.querySelector('.inline-note')).toHaveTextContent('Cannot be reached')
  })

  it('keeps an info line free of the alert icon', () => {
    const { container } = setup(<ConfigNote tone="info">Last sent today</ConfigNote>)

    expect(container.querySelector('.inline-note')).toHaveAttribute('data-tone', 'info')
    expect(container.querySelector('.inline-note svg')).toBeNull()
  })
})
