// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook, waitFor, act, cleanup } from '@testing-library/react'
import { installB3d } from '../../test/b3d-mock'
import { makeInstallLog } from '../../test/fixtures'
import { useAutoUpdateRunner } from './useAutoUpdateRunner'
import type { AutoUpdateRunnerInputs } from './useAutoUpdateRunner'
import { trackOp } from '../plugin-store/ops/opsInFlight'
import { pluginAt, printerRunning, ALL_CHANNELS, REGISTRY_URL } from './autoUpdateFixtures'

const CHANNEL_PREFS = { ...ALL_CHANNELS, setPref: vi.fn(), clearPref: vi.fn() }
const PRINTERS = [printerRunning({ wled: '1.0.0', afc: '1.0.0' })]
const PLUGINS = [pluginAt('wled', '2.0.0'), pluginAt('afc', '3.0.0')]
const IDLE = { 'printer-1': 'idle' as const }

function runnerInputs(overrides: Partial<AutoUpdateRunnerInputs> = {}): AutoUpdateRunnerInputs {
  return { printers: PRINTERS, plugins: PLUGINS, channelPrefs: CHANNEL_PREFS, savedVarsFor: () => ({}), printStates: IDLE, appBusy: false, onInstalled: vi.fn(), ...overrides }
}

function installedLog() {
  return { installedIds: [], log: makeInstallLog('plugin') }
}

function bench(optedIn: string[], install = vi.fn().mockResolvedValue(installedLog())) {
  const harness = installB3d({ settings: { get: vi.fn().mockResolvedValue({ autoUpdatePlugins: optedIn }) }, store: { install } })

  return { ...harness, install }
}

async function settle(settingsGet: unknown) {
  await waitFor(() => expect(settingsGet).toHaveBeenCalled())
  await act(async () => {})
}

describe('useAutoUpdateRunner', () => {
  afterEach(cleanup)

  it('updates an opted-in plugin with the arguments the store update sends', async () => {
    const { install } = bench(['wled'])
    const onInstalled = vi.fn()
    const { result } = renderHook(() => useAutoUpdateRunner(runnerInputs({ onInstalled })))

    await waitFor(() => expect(result.current).toEqual([{ printerId: 'printer-1', pluginId: 'wled', version: '2.0.0', ok: true }]))
    expect(install).toHaveBeenCalledWith('printer-1', 'wled', {}, [], REGISTRY_URL, 'stable')
    expect(install).toHaveBeenCalledTimes(1)
    expect(onInstalled).toHaveBeenCalledWith('printer-1')
  })

  it('leaves a plugin the user did not opt in', async () => {
    const { install, b3d } = bench(['other'])
    renderHook(() => useAutoUpdateRunner(runnerInputs()))

    await settle(b3d.settings.get)
    expect(install).not.toHaveBeenCalled()
  })

  it('waits while the printer prints, or has not reported, and runs when the print ends', async () => {
    const { install, b3d } = bench(['wled'])
    const { rerender } = renderHook((props: AutoUpdateRunnerInputs) => useAutoUpdateRunner(props), { initialProps: runnerInputs({ printStates: {} }) })
    await settle(b3d.settings.get)
    rerender(runnerInputs({ printStates: { 'printer-1': 'printing' } }))
    await act(async () => {})
    expect(install).not.toHaveBeenCalled()

    rerender(runnerInputs({ printStates: IDLE }))
    await waitFor(() => expect(install).toHaveBeenCalledTimes(1))
  })

  it('waits while the app itself is installing', async () => {
    const { install, b3d } = bench(['wled'])
    const { rerender } = renderHook((props: AutoUpdateRunnerInputs) => useAutoUpdateRunner(props), { initialProps: runnerInputs({ appBusy: true }) })
    await act(async () => {})
    expect(b3d.settings.get).not.toHaveBeenCalled()
    expect(install).not.toHaveBeenCalled()

    rerender(runnerInputs({ appBusy: false }))
    await waitFor(() => expect(install).toHaveBeenCalledTimes(1))
  })

  it('waits while a store card or panel has an install or update running', async () => {
    const { install } = bench(['wled'])
    const endStoreOp = trackOp()
    renderHook(() => useAutoUpdateRunner(runnerInputs()))
    await act(async () => {})
    expect(install).not.toHaveBeenCalled()

    act(() => endStoreOp())
    await waitFor(() => expect(install).toHaveBeenCalledTimes(1))
  })

  it('runs one update at a time', async () => {
    const releases: Array<() => void> = []
    const install = vi.fn((..._args: unknown[]) => new Promise<ReturnType<typeof installedLog>>((resolve) => { releases.push(() => resolve(installedLog())) }))
    bench(['wled', 'afc'], install)
    const { result } = renderHook(() => useAutoUpdateRunner(runnerInputs()))

    await waitFor(() => expect(install).toHaveBeenCalledTimes(1))
    await act(async () => {})
    expect(install).toHaveBeenCalledTimes(1)
    await act(async () => { releases[0]() })
    await waitFor(() => expect(install).toHaveBeenCalledTimes(2))
    expect(install.mock.calls.map((call) => call[1])).toEqual(['wled', 'afc'])
    await act(async () => { releases[1]() })
    await waitFor(() => expect(result.current.map((outcome) => outcome.pluginId)).toEqual(['wled', 'afc']))
  })

  it('reports a failed update with the printer message, and does not try it again', async () => {
    const install = vi.fn().mockRejectedValue(new Error("Error invoking remote method 'store:install': Error: not enough space"))
    const { b3d } = bench(['wled'], install)
    const onInstalled = vi.fn()
    const { result } = renderHook(() => useAutoUpdateRunner(runnerInputs({ onInstalled })))

    await waitFor(() => expect(result.current).toEqual([{ printerId: 'printer-1', pluginId: 'wled', version: '2.0.0', ok: false, error: 'not enough space' }]))
    await settle(b3d.settings.get)
    expect(install).toHaveBeenCalledTimes(1)
    expect(onInstalled).not.toHaveBeenCalled()
  })
})
