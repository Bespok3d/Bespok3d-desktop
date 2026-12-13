// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { screen } from '@testing-library/react'
import { setup } from '../../../test/harness'
import { makeT } from '../../../i18n'
import { QueueNote } from './queue-note'

const en = makeT('en')

describe('QueueNote', () => {
  it('says the install starts when the print ends', () => {
    setup(<QueueNote />)

    expect(screen.getByRole('status')).toHaveTextContent(en('panel.queue.note'))
  })
})
