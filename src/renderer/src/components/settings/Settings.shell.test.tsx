// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Mock } from 'vitest'
import { screen } from '@testing-library/react'
import { setup } from '../../test/harness'
import { makeT } from '../../i18n'
import { showsUnreleasedFeatures } from '../../utils/unreleased-features'
import { Settings } from './index'

vi.mock('../../utils/unreleased-features', () => ({ showsUnreleasedFeatures: vi.fn(() => true) }))

beforeEach(() => { vi.mocked(showsUnreleasedFeatures).mockReturnValue(true) })

const en = makeT('en')

function settingsProps(onClose: Mock<() => void>) {
  return {
    onClose: onClose as () => void, printers: [], onAddPrinter: vi.fn(), onRemovePrinter: vi.fn(), onUpdatePrinterIcon: vi.fn(),
    onEnrollPrinter: vi.fn(), onRepairPrinter: vi.fn(), onRecoverPrinter: vi.fn(), onReinstallPlugins: vi.fn(), onViewEnrollmentLog: vi.fn(), onUpdateDaemon: vi.fn(), onUpdateJinni: vi.fn(), onDeactivatePrinter: vi.fn(),
    onReactivatePrinter: vi.fn(), onUninstallPrinter: vi.fn(), onSetCustomSshCredentials: vi.fn(),
    theme: 'system' as const, onSetTheme: vi.fn(), density: 'comfortable' as const, onSetDensity: vi.fn(),
    storeGrouped: false, onSetStoreGrouped: vi.fn(), localePref: 'system', onSetLocale: vi.fn(),
    selectedPrinter: null, scopedPluginVars: {}, onScopedPluginVarsChange: vi.fn(), onOpenPlugin: vi.fn(),
  }
}

function navPosition(tKey: string): number {
  return screen.getAllByRole('button').map((button) => button.textContent).indexOf(en(tKey))
}

describe('Settings shell', () => {
  it('switches panes from the nav and closes', async () => {
    var onClose = vi.fn<() => void>()
    var { user } = setup(<Settings {...settingsProps(onClose)} />, { withCatalog: true, catalog: [] })

    await user.click(screen.getByRole('button', { name: en('set.printers') }))
    expect(screen.getByText(en('printers.intro'))).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: en('btn.close') }))
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('a dev run lists Keys and Labs', () => {
    setup(<Settings {...settingsProps(vi.fn<() => void>())} />, { withCatalog: true, catalog: [] })
    expect(screen.getByRole('button', { name: en('set.keys') })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: en('set.labs') })).toBeInTheDocument()
  })

  it('a released build keeps the key management surface and leaves Labs out', () => {
    vi.mocked(showsUnreleasedFeatures).mockReturnValue(false)
    setup(<Settings {...settingsProps(vi.fn())} />, { withCatalog: true, catalog: [] })
    expect(screen.getByRole('button', { name: en('set.keys') })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: en('set.labs') })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: en('set.printers') })).toBeInTheDocument()
  })

  it('puts Notifications right after General and Auto-update right after Plugin defaults', () => {
    setup(<Settings {...settingsProps(vi.fn<() => void>())} />, { withCatalog: true, catalog: [] })
    expect(navPosition('set.notifications')).toBe(navPosition('set.general') + 1)
    expect(navPosition('set.auto_update')).toBe(navPosition('set.plugin_defaults') + 1)
  })

  it('filters the nav with the search box', async () => {
    var { user } = setup(<Settings {...settingsProps(vi.fn<() => void>())} />, { withCatalog: true, catalog: [] })
    await user.type(screen.getByPlaceholderText(en('set.search')), 'Printers')
    expect(screen.getByRole('button', { name: en('set.printers') })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: en('set.general') })).not.toBeInTheDocument()
  })
})
