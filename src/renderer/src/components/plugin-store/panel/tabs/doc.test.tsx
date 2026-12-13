// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { setup } from '../../../../test/harness'
import { makePlugin } from '../../../../test/fixtures'
import { makeT } from '../../../../i18n'
import { PanelDoc } from './doc'

const en = makeT('en')
const HOMEPAGE = 'https://github.com/Bespok3d/u1-hw-camera'

describe('what the Docs tab shows', () => {
  it('reads the bundled doc inside the prose block, with the homepage as a text link', () => {
    setup(<PanelDoc plugin={makePlugin({ doc: 'First paragraph.\n\nSecond paragraph.', homepage: HOMEPAGE })} />)
    expect(document.querySelectorAll('.prose p')).toHaveLength(2)
    const link = screen.getByRole('link', { name: en('panel.docs.homepage') })
    expect(link).toHaveClass('text-link')
    expect(link).toHaveAttribute('href', HOMEPAGE)
  })

  it('shows no homepage link when the plugin has none', () => {
    setup(<PanelDoc plugin={makePlugin({ doc: 'Words.' })} />)
    expect(screen.queryByRole('link', { name: en('panel.docs.homepage') })).toBeNull()
  })

  it('says the doc lives elsewhere when the plugin ships no doc', async () => {
    setup(<PanelDoc plugin={makePlugin()} />, { b3d: { localStore: { doc: vi.fn().mockResolvedValue(null) } } })
    expect(await screen.findByText(en('store.doc_external_only'))).toHaveClass('ink-3')
  })
})
