// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { setup } from '../../../../test/harness'
import { makePlugin } from '../../../../test/fixtures'
import { PluginCard, type PluginCardProps } from './PluginCard'

function cardWith(change: Partial<PluginCardProps>) {
  return <PluginCard plugin={makePlugin()} displayVersion="1.0.0" displayChannel="stable" layout="grid" onOpen={() => undefined} installed={false} hasUpdate={false} {...change} />
}

describe('PluginCard mode', () => {
  it.each([
    ['idle', {}],
    ['working', { ops: { phase: 'working' as const, stepLabel: 'Sending' } }],
    ['error', { ops: { phase: 'error' as const, stepLabel: '' } }],
    ['settings', { awaitingSettings: true }],
    ['done', { justInstalled: true }],
  ])('marks the card %s', (mode, change) => {
    var { container } = setup(cardWith(change))

    expect(container.querySelector('.card')).toHaveAttribute('data-mode', mode)
  })
})
