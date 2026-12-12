// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { screen } from '@testing-library/react'
import { setup } from '../../../test/harness'
import { makeAdapterInfo } from '../../../test/fixtures'
import { AdaptersPane } from './AdaptersPane'

describe('AdaptersPane', () => {
  it('lists installed adapters', () => {
    setup(<AdaptersPane adapters={[makeAdapterInfo({ title: 'Snapmaker U1', vendor: 'Snapmaker', version: '1.0.0' })]} printers={[]} />)
    expect(screen.getByText('Snapmaker U1')).toBeInTheDocument()
  })

  it('shows an empty state when no adapters are loaded', () => {
    setup(<AdaptersPane adapters={[]} printers={[]} />)
    expect(screen.getByText('No adapters loaded.')).toBeInTheDocument()
  })

  it('shows the current adapter shape in the developer reference', async () => {
    const { user } = setup(<AdaptersPane adapters={[]} printers={[]} />)
    await user.click(screen.getByText('Interface contract: the adapter client and its manifest'))
    expect(screen.getByText('The client, passed to serveAdapter()')).toBeInTheDocument()
    expect(screen.getByText('steps[].run')).toBeInTheDocument()
    expect(screen.getByText('verify-enrolled')).toBeInTheDocument()
    expect(screen.queryByText(/registerAdapter|AdapterDefinition/)).not.toBeInTheDocument()
  })
})
