// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { screen, act, waitFor, within } from '@testing-library/react'
import { setup } from '../../../test/harness'
import { makeT } from '../../../i18n'
import { makePlugin, makeIndexEntry, makeInstallLog } from '../../../test/fixtures'
import { PluginPanel } from '.'

const en = makeT('en')
const OFFICIAL_URL = 'github:Bespok3d/main-index/index.json'

interface Deferred<Value> {
  promise: Promise<Value>
  resolve: (value: Value) => void
}

function deferred<Value>(): Deferred<Value> {
  var resolveFn!: (value: Value) => void
  var promise = new Promise<Value>(function capture(res) { resolveFn = res })

  return { promise, resolve: resolveFn }
}

function targetWithDep() {
  return makePlugin({ id: 'demo', name: 'demo', deps: ['rfid-ntag'], description: 'A demo plugin' })
}

describe('PluginPanel install wiring', () => {
  it('installs with the resolved missing deps, streams progress, and reports completion', async () => {
    var pending = deferred<{ installedIds: string[]; log: InstallLog }>()
    var install = vi.fn(() => pending.promise)
    var onOperationDone = vi.fn()
    var { user, emit, b3d } = setup(
      <PluginPanel
        plugin={targetWithDep()}
        installed={false}
        hasUpdate={false}
        printerId="printer-1"
        allInstalledIds={[]}
        onClose={vi.fn()}
        onOperationDone={onOperationDone}
      />,
      { withCatalog: true, catalog: [makeIndexEntry({ name: 'demo', deps: ['rfid-ntag'] })], b3d: { store: { install } } },
    )

    await screen.findByText(en('store.deps_autoinstall', { deps: 'rfid-ntag' }))
    await user.click(screen.getByRole('button', { name: en('btn.install') }))

    expect(install).toHaveBeenCalledWith('printer-1', 'demo', undefined, ['rfid-ntag'], OFFICIAL_URL, 'stable')
    expect(b3d.store.onPluginProgress).toHaveBeenCalled()

    act(() => emit.pluginProgress({ printerId: 'printer-1', pluginId: 'demo', step: { kind: 'app', key: 'sending' } }))
    // The live step shows in the auto-opened run modal (and mirrored in the inline working strip).
    expect(screen.getAllByText(en('progress.sending')).length).toBeGreaterThan(0)

    pending.resolve({ installedIds: ['rfid-ntag', 'demo'], log: makeInstallLog('demo') })
    await waitFor(() => expect(onOperationDone).toHaveBeenCalledWith(['rfid-ntag', 'demo'], 'demo', 'install', expect.anything()))
  })

  it('auto-opens a run modal that stays open until dismissed, then shows the result', async () => {
    var pending = deferred<{ installedIds: string[]; log: InstallLog }>()
    var install = vi.fn(() => pending.promise)
    var { user, emit } = setup(
      <PluginPanel
        plugin={makePlugin({ id: 'demo' })}
        installed={false} hasUpdate={false} printerId="printer-1" allInstalledIds={[]}
        onClose={vi.fn()} onOperationDone={vi.fn()}
      />,
      { withCatalog: true, catalog: [makeIndexEntry({ name: 'demo' })], b3d: { store: { install } } },
    )

    await user.click(screen.getByRole('button', { name: en('btn.install') }))
    // The modal is open while installing (no click needed) and shows the live trail.
    expect(await screen.findByText(en('install.live.title'))).toBeInTheDocument()
    act(() => emit.pluginProgress({ printerId: 'printer-1', pluginId: 'demo', step: { kind: 'phase', phaseId: 'symlinks', phaseLabel: 'Symlinks', ok: true } }))
    expect(screen.getAllByText(en('install.phase.symlinks')).length).toBeGreaterThan(0)

    // On completion it stays open, swapping to the result with a dismiss action.
    pending.resolve({ installedIds: ['demo'], log: makeInstallLog('demo') })
    const dismiss = await screen.findByRole('button', { name: en('install.run.dismiss') })
    expect(screen.getByText(en('install.run.done'))).toBeInTheDocument()

    await user.click(dismiss)
    expect(screen.queryByText(en('install.run.done'))).not.toBeInTheDocument()
  })

  it('disables Install until a printer is selected', () => {
    setup(
      <PluginPanel plugin={makePlugin()} installed={false} hasUpdate={false} allInstalledIds={[]} onClose={vi.fn()} />,
      { withCatalog: true, catalog: [makeIndexEntry()] },
    )
    expect(screen.getByRole('button', { name: en('btn.install') })).toBeDisabled()
  })

  it('surfaces an install failure in a 3-tier modal: plain headline, raw error behind a detail toggle, report + retry', async () => {
    var install = vi.fn().mockRejectedValue(new Error('klipper_requirements.txt is present but nothing was baked'))
    var { user } = setup(
      <PluginPanel plugin={makePlugin()} installed={false} hasUpdate={false} printerId="printer-1" allInstalledIds={[]} onClose={vi.fn()} onOperationDone={vi.fn()} />,
      { withCatalog: true, catalog: [makeIndexEntry()], b3d: { store: { install } } },
    )
    await user.click(screen.getByRole('button', { name: en('btn.install') }))

    // Plain headline shown; the raw daemon string is NOT the primary, unexplained surface.
    expect(await screen.findByText(/Could not install/)).toBeInTheDocument()
    expect(screen.queryByText(/nothing was baked/)).not.toBeInTheDocument()

    // Raw error is reachable behind the Technical-details expander.
    await user.click(screen.getByRole('button', { name: en('report.show_tech') }))
    expect(screen.getByText(/nothing was baked/)).toBeInTheDocument()

    // Report a problem (the plugin has a github source) + retry are offered.
    expect(screen.getByRole('button', { name: en('install_error.report') })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: en('btn.retry') })).toBeInTheDocument()
  })
})

function startDemoInstall() {
  var install = vi.fn(() => new Promise<never>(function never() {}))
  var harness = setup(
    <PluginPanel
      plugin={makePlugin({ id: 'demo' })}
      installed={false} hasUpdate={false} printerId="printer-1" allInstalledIds={[]}
      onClose={vi.fn()} onOperationDone={vi.fn()}
    />,
    { withCatalog: true, catalog: [makeIndexEntry({ name: 'demo' })], b3d: { store: { install } } },
  )

  return harness
}

function liveStepRow(text: string): HTMLElement {
  const row = screen.getAllByText(text).map((label) => label.closest<HTMLElement>('.install-live-step')).find(Boolean)
  if (!row) throw new Error(`no live step row holds "${text}"`)

  return row
}

describe('PluginPanel live step trail', () => {
  it('marks a failed step as failed, not with a green check, once a later step arrives', async () => {
    var { user, emit } = startDemoInstall()
    await user.click(screen.getByRole('button', { name: en('btn.install') }))
    await screen.findByText(en('install.live.title'))

    act(() => emit.pluginProgress({ printerId: 'printer-1', pluginId: 'demo', step: { kind: 'phase', phaseId: 'start', phaseLabel: 'Start commands', ok: false } }))
    act(() => emit.pluginProgress({ printerId: 'printer-1', pluginId: 'demo', step: { kind: 'phase', phaseId: 'rollback', phaseLabel: 'Roll back', ok: true } }))

    const failedRow = liveStepRow(en('progress.phase_failed', { phase: en('install.phase.start') }))
    expect(failedRow.querySelector('.install-icon-ok')).toBeNull()
    expect(failedRow.querySelector('.u-err')).not.toBeNull()
  })

  it('keeps a spinner below a failed newest step while the printer recovers from it', async () => {
    var { user, emit } = startDemoInstall()
    await user.click(screen.getByRole('button', { name: en('btn.install') }))
    await screen.findByText(en('install.live.title'))

    act(() => emit.pluginProgress({ printerId: 'printer-1', pluginId: 'demo', step: { kind: 'phase', phaseId: 'start', phaseLabel: 'Start commands', ok: false } }))

    const failedRow = liveStepRow(en('progress.phase_failed', { phase: en('install.phase.start') }))
    expect(failedRow.querySelector('.u-err')).not.toBeNull()
    expect(failedRow.nextElementSibling?.querySelector('.install-step-spinner')).not.toBeNull()
  })

  it('shows only the steps of the printer this install runs on', async () => {
    var { user, emit } = startDemoInstall()
    await user.click(screen.getByRole('button', { name: en('btn.install') }))
    await screen.findByText(en('install.live.title'))

    act(() => emit.pluginProgress({ printerId: 'printer-2', pluginId: 'demo', step: { kind: 'app', key: 'sending' } }))
    expect(screen.queryByText(en('progress.sending'))).not.toBeInTheDocument()

    act(() => emit.pluginProgress({ printerId: 'printer-1', pluginId: 'demo', step: { kind: 'app', key: 'sending' } }))
    expect(liveStepRow(en('progress.sending'))).toBeInTheDocument()
  })
})

describe('PluginPanel run modal dismissal', () => {
  it('the X closes the run modal during install and a later progress event does not reopen it', async () => {
    var pending = deferred<{ installedIds: string[]; log: InstallLog }>()
    var install = vi.fn(() => pending.promise)
    var { user, emit } = setup(
      <PluginPanel
        plugin={makePlugin({ id: 'demo' })}
        installed={false} hasUpdate={false} printerId="printer-1" allInstalledIds={[]}
        onClose={vi.fn()} onOperationDone={vi.fn()}
      />,
      { withCatalog: true, catalog: [makeIndexEntry({ name: 'demo' })], b3d: { store: { install } } },
    )

    await user.click(screen.getByRole('button', { name: en('btn.install') }))
    expect(await screen.findByText(en('install.live.title'))).toBeInTheDocument()

    const modal = document.querySelector('.modal.install-log') as HTMLElement
    await user.click(within(modal).getByRole('button', { name: en('install.log.close') }))
    expect(screen.queryByText(en('install.live.title'))).not.toBeInTheDocument()

    act(() => emit.pluginProgress({ printerId: 'printer-1', pluginId: 'demo', step: { kind: 'phase', phaseId: 'symlinks', phaseLabel: 'Symlinks', ok: true } }))
    expect(screen.queryByText(en('install.live.title'))).not.toBeInTheDocument()
  })
})

describe('PluginPanel settings before install', () => {
  const hostField = { key: 'PANDA_HOST', label: 'Panda Breath address', type: 'text' as const, scope: 'printer' as const, default: 'panda.local' }

  it('opens the Config tab on the first Install click, and installs on the next', async () => {
    var install = vi.fn(() => new Promise<never>(function never() {}))
    var { user } = setup(
      <PluginPanel
        plugin={makePlugin({ id: 'demo', config: [hostField] })}
        installed={false} hasUpdate={false} printerId="printer-1" allInstalledIds={[]}
        onClose={vi.fn()} onOperationDone={vi.fn()}
      />,
      { withCatalog: true, catalog: [makeIndexEntry({ name: 'demo' })], b3d: { store: { install } } },
    )

    await user.click(screen.getByRole('button', { name: en('btn.install') }))
    expect(install).not.toHaveBeenCalled()
    expect(await screen.findByText('Panda Breath address')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: en('btn.install') }))
    expect(install).toHaveBeenCalled()
  })

  const notifyField = { key: 'NOTIFY_URL', label: 'Notify address', type: 'text' as const, scope: 'global' as const, default: 'http://notify.local' }

  function renderInstalled(pluginConfig: (printerId: string, pluginId: string) => Promise<Record<string, string> | null>, install: () => Promise<never>) {
    return setup(
      <PluginPanel
        plugin={makePlugin({ id: 'demo', config: [hostField, notifyField] })}
        installed hasUpdate printerId="printer-1" allInstalledIds={['demo']}
        onClose={vi.fn()} onOperationDone={vi.fn()} initialTab="overview"
      />,
      { withCatalog: true, catalog: [makeIndexEntry({ name: 'demo' })], b3d: { store: { install, pluginConfig } } },
    )
  }

  it('installs straight away on an installed plugin whose printer holds every setting', async () => {
    var install = vi.fn(() => new Promise<never>(function never() {}))
    var pluginConfig = vi.fn().mockResolvedValue({ PANDA_HOST: 'panda.local', NOTIFY_URL: 'http://notify.local' })
    var { user } = renderInstalled(pluginConfig, install)
    await waitFor(() => expect(pluginConfig).toHaveBeenCalledWith('printer-1', 'demo'))

    await user.click(screen.getByRole('button', { name: en('btn.update') }))
    expect(install).toHaveBeenCalled()
  })

  it('opens the Config tab first when the printer holds no value for a setting a newer version added', async () => {
    var install = vi.fn(() => new Promise<never>(function never() {}))
    var pluginConfig = vi.fn().mockResolvedValue({ PANDA_HOST: 'panda.local' })
    var { user } = renderInstalled(pluginConfig, install)
    await waitFor(() => expect(pluginConfig).toHaveBeenCalledWith('printer-1', 'demo'))
    await act(async () => { await Promise.resolve() })

    await user.click(screen.getByRole('button', { name: en('btn.update') }))
    expect(install).not.toHaveBeenCalled()
    expect(await screen.findByText('Notify address')).toBeInTheDocument()
  })

  it('installs straight away when the printer cannot say what it holds', async () => {
    var install = vi.fn(() => new Promise<never>(function never() {}))
    var pluginConfig = vi.fn().mockResolvedValue(null)
    var { user } = renderInstalled(pluginConfig, install)
    await waitFor(() => expect(pluginConfig).toHaveBeenCalledWith('printer-1', 'demo'))

    await user.click(screen.getByRole('button', { name: en('btn.update') }))
    expect(install).toHaveBeenCalled()
  })
})
