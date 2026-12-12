// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
// A setting that asks for the printer's name starts from the name this computer gave the printer, and
// the user can still type another one.
import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { setup } from '../../../test/harness'
import { makePlugin, makePrinter, makeIndexEntry } from '../../../test/fixtures'
import { PluginPanel } from '.'

const LOCATION_FIELD = { key: 'SPOOLMAN_LOCATION', label: 'Location', type: 'text' as const, scope: 'printer' as const, default: '', defaultFrom: 'printer-name' as const }

function panelFor(printerName: string) {
  const plugin = makePlugin({ id: 'demo', config: [LOCATION_FIELD] })

  return setup(
    <PluginPanel plugin={plugin} printer={makePrinter({ nick: printerName })} installed={false} hasUpdate={false} printerId="printer-1" initialTab="config"
      onClose={vi.fn()} onOperationDone={vi.fn()} />,
    { withCatalog: true, catalog: [makeIndexEntry({ name: 'demo' })] },
  )
}

describe('a setting that starts from the printer name', () => {
  it('starts filled with the name of the selected printer', () => {
    panelFor('unU1')

    expect(screen.getByDisplayValue('unU1')).toBeInTheDocument()
  })

  it('takes another name the user types', async () => {
    const { user } = panelFor('unU1')
    const locationInput = screen.getByDisplayValue('unU1')
    await user.clear(locationInput)
    await user.type(locationInput, 'Garage')

    expect(screen.getByDisplayValue('Garage')).toBeInTheDocument()
  })
})
