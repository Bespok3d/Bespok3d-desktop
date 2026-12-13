// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { setup } from '../../../../test/harness'
import { makeT } from '../../../../i18n'
import { makeSource } from '../../../../test/fixtures'
import { InstallPick } from './InstallPick'

const en = makeT('en')
const PICK = makeSource({ version: '1.4.0', channel: 'stable', downloadUrl: 'https://github.com/Bespok3d/demo/releases/download/v1.4.0/demo.b3' })

describe('InstallPick', () => {
  it('shows the download count when the release host reports one', async () => {
    var assetInfo = vi.fn().mockResolvedValue({ downloadCount: 1200, publishedAt: '2026-03-01' })
    setup(<InstallPick pick={PICK} />, { b3d: { registry: { assetInfo } } })

    expect(await screen.findByText(en('store.downloads', { count: 1200 }))).toBeInTheDocument()
    expect(screen.getByText(en('store.published', { date: '2026-03-01' }))).toBeInTheDocument()
  })

  it('shows no download count and no date when the host reports none', async () => {
    var assetInfo = vi.fn().mockResolvedValue({ downloadCount: null, publishedAt: null })
    setup(<InstallPick pick={PICK} />, { b3d: { registry: { assetInfo } } })

    await vi.waitFor(() => expect(assetInfo).toHaveBeenCalled())
    expect(screen.queryByText(/downloads/i)).not.toBeInTheDocument()
    expect(screen.getByText(en('panel.pick.hint'))).toBeInTheDocument()
  })
})
