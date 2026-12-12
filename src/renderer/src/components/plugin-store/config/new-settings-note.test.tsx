// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { setup } from '../../../test/harness'
import { makePlugin } from '../../../test/fixtures'
import type { PluginConfigField } from '../../../data/types'
import { NewSettingsNote } from './new-settings-note'
import { PanelConfigArea } from './config-form'

const NOTIFY_FIELD: PluginConfigField = { key: 'NOTIFY_URL', label: 'Notify address', type: 'text', scope: 'global', default: 'http://notify.local' }
const RETRIES_FIELD: PluginConfigField = { key: 'RETRIES', label: 'Retries', type: 'number', scope: 'global', default: '3' }
const TOKEN_FIELD: PluginConfigField = { key: 'TOKEN', label: 'Token', type: 'text', scope: 'global', required: true, default: 'set-me' }

describe('NewSettingsNote', () => {
  it('shows nothing when the version brings no new option', () => {
    const { container } = setup(<NewSettingsNote fields={[]} />)

    expect(container).toBeEmptyDOMElement()
  })

  it('brings the good news and names every new option', () => {
    setup(<NewSettingsNote fields={[NOTIFY_FIELD, RETRIES_FIELD]} />)

    expect(screen.getByRole('note')).toHaveTextContent('Good news')
    expect(screen.getByRole('note')).toHaveTextContent('New options: Notify address, Retries.')
  })
})

describe('the installed Config tab after an update', () => {
  it('names the new optional settings, not the new required one', () => {
    const plugin = makePlugin({ id: 'notify', config: [NOTIFY_FIELD, TOKEN_FIELD] })
    setup(
      <PanelConfigArea
        plugin={plugin} installed printerId="printer-1" newSettings={[NOTIFY_FIELD, TOKEN_FIELD]}
        appliedVars={undefined} appliedVarsAt={undefined}
        multiVars={{}} onMultiVars={() => {}} onApplied={() => {}}
      />,
      { b3d: { store: { pluginConfig: vi.fn().mockResolvedValue({ vars: {} }) } } },
    )

    expect(screen.getByRole('note')).toHaveTextContent('New options: Notify address.')
  })
})
