// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { setup } from '../../test/harness'
import { makeT } from '../../i18n'
import { NewPluginNotice } from './NewPluginNotice'

const en = makeT('en')

describe('NewPluginNotice', () => {
  it('names the plugin and its tagline, and Open and Dismiss call back', async () => {
    const onOpen = vi.fn()
    const onDismiss = vi.fn()
    const { user } = setup(<NewPluginNotice title="Camera Stream" tagline="Live bed view" category="camera" channel="stable" onOpen={onOpen} onDismiss={onDismiss} />)

    expect(screen.getByText(en('notice.new_plugin.eyebrow'))).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Camera Stream' })).toBeInTheDocument()
    expect(screen.getByText('Live bed view')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: en('btn.open') }))
    await user.click(screen.getByRole('button', { name: en('btn.dismiss') }))
    expect(onOpen).toHaveBeenCalledOnce()
    expect(onDismiss).toHaveBeenCalledOnce()
  })
})
