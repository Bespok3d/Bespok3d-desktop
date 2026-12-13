// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { readFileSync } from 'fs'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, act, fireEvent, waitFor, within } from '@testing-library/react'
import { setup } from './test/harness'
import { makeAdapterInfo, makeCatalog, makeEnrollEvent } from './test/fixtures'
import { makeT } from './i18n'
import type { PrinterRecord } from './env'
import { showsUnreleasedFeatures } from './utils/unreleased-features'
import App from './App'

const en = makeT('en')

const FACTORY_LOGIN = { user: 'root', password: '', port: 22 }

vi.mock('./utils/unreleased-features', () => ({ showsUnreleasedFeatures: vi.fn(() => true) }))

// App's useDisplayPrefs reads prefers-color-scheme; jsdom has no matchMedia, so stub it before render.
beforeEach(() => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as never
  vi.mocked(showsUnreleasedFeatures).mockReturnValue(true)
})
afterEach(() => vi.useRealTimers())

const enrolledRecord = {
  id: 'printer-1', nick: 'Alpha', model: 'Snapmaker U1', adapter: 'snapmaker-u1',
  host: 'alpha.local', ip: '192.0.2.1', status: 'online', installedIds: ['spoolman'],
  enrollmentLog: { enrolledAt: '2026-01-01', adapterId: 'snapmaker-u1', steps: [] },
  holdsDaemonAccess: true,
} as unknown as PrinterRecord

// A printer that answers "the daemon is not there" is not graded on that one answer: the app probes
// again a moment later and only then puts a banner up, so these waits outlast that confirming probe.
const AFTER_THE_CONFIRMING_PROBE = { timeout: 3000 }
// The access modal asks the printer for the grant on this interval; the test steps the clock instead
// of sleeping through it, so a busy machine cannot push the wait past the test's limit.
const GRANT_POLL_MS = 3000

function renderApp(printersOverride: Record<string, unknown>, records: PrinterRecord[] = [enrolledRecord], accessOverride: Partial<Window['b3d']['access']> = {}) {
  return setup(<App />, { b3d: { printers: { load: vi.fn().mockResolvedValue(records), ...printersOverride }, access: accessOverride } })
}

function freshAccessFixture(id: string): PrinterRecord {
  return { id, nick: 'Fixture U1', model: 'Snapmaker U1', adapter: 'snapmaker-u1', host: 'fixture.local', ip: '192.0.2.23', status: 'online', installedIds: [], holdsDaemonAccess: false } as unknown as PrinterRecord
}

describe('App flow: a known enrolled printer whose daemon went down (groups 2-4)', () => {
  it.each([
    { clientContext: 'same-machine fresh profile', printerId: 'fixture-printer', ip: '192.0.2.23' },
    { clientContext: 'other-machine client', printerId: 'fixture-printer-remote', ip: '192.0.2.24' },
  ])('routes a $clientContext through request and grant without SSH enrollment', async ({ printerId, ip }) => {
    const freshProfilePrinter = {
      id: printerId, nick: 'Fixture U1', model: 'Snapmaker U1', adapter: 'snapmaker-u1',
      host: 'fixture.local', ip, status: 'online', installedIds: [], holdsDaemonAccess: false,
    } as unknown as PrinterRecord
    var accessStatus = vi.fn().mockResolvedValueOnce('pending').mockResolvedValueOnce('granted')
    var { user, b3d } = renderApp({
      checkDaemon: vi.fn().mockResolvedValue({ isManaged: false, reach: 'alive-no-ssh', sshOpen: false, accessState: 'present-awaiting-access', ip, networkInterfaces: [] }),
    }, [freshProfilePrinter], { request: vi.fn().mockResolvedValue({ ok: true }), status: accessStatus })
    await user.click(await screen.findByRole('button', { name: en('banner.access_action') }))
    vi.useFakeTimers()
    fireEvent.click(screen.getByRole('button', { name: en('access.choice.steps_only') }))
    await act(async () => { await Promise.resolve() })

    expect(screen.getByText(en('access.waiting.title'))).toBeInTheDocument()
    await act(async () => { vi.advanceTimersByTime(GRANT_POLL_MS) })
    expect(accessStatus).toHaveBeenCalledWith(printerId)
    await act(async () => { vi.advanceTimersByTime(GRANT_POLL_MS) })
    expect(screen.getByText(en('access.granted.title'))).toBeInTheDocument()
    expect(b3d.access.request).toHaveBeenCalledWith(printerId, '')
    vi.useRealTimers()
    await user.click(screen.getByRole('button', { name: en('access.done') }))
    expect(b3d.printers.enroll).not.toHaveBeenCalled()
    expect(b3d.printers.checkSshOpen).not.toHaveBeenCalled()
  })
})

describe('App flow: requests never fall through to enrollment', () => {
  it('reopens a saved printer with rejected credentials into the access request path', async () => {
    var { user, b3d } = renderApp({
      checkDaemon: vi.fn().mockResolvedValue({ isManaged: false, reach: 'alive-no-ssh', sshOpen: false, accessState: 'credentials-rejected', ip: '192.0.2.30', networkInterfaces: [] }),
    })
    await user.click(await screen.findByRole('button', { name: en('banner.access_action') }))
    await user.click(screen.getByRole('button', { name: en('access.choice.steps_only') }))

    expect(await screen.findByText(en('access.waiting.title'))).toBeInTheDocument()
    expect(b3d.access.request).toHaveBeenCalledWith('printer-1', '')
    expect(b3d.printers.enroll).not.toHaveBeenCalled()
    expect(b3d.printers.checkSshOpen).not.toHaveBeenCalled()
  })

  it('shows an unrecognized service diagnosis without a dead access action', async () => {
    var { b3d } = renderApp({
      checkDaemon: vi.fn().mockResolvedValue({ isManaged: false, reach: 'alive-no-ssh', sshOpen: false, accessState: 'unrecognized', ip: '192.0.2.1', networkInterfaces: [] }),
    })
    expect(await screen.findByText(en('banner.access_unrecognized', { name: enrolledRecord.nick }))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: en('banner.access_action') })).not.toBeInTheDocument()

    expect(b3d.printers.enroll).not.toHaveBeenCalled()
    expect(b3d.printers.checkSshOpen).not.toHaveBeenCalled()
  })

  it('adds a fresh printer directly to access request instead of SSH enrollment', async () => {
    const checkDaemon = vi.fn().mockResolvedValue({ isManaged: false, reach: 'alive-no-ssh', sshOpen: false, accessState: 'present-awaiting-access', ip: '192.0.2.25', networkInterfaces: [] })
    var { user, b3d } = renderApp({ checkDaemon }, [])
    await user.click(screen.getByRole('button', { name: en('header.add_printer') }))
    await user.click(await screen.findByRole('button', { name: en('add.tab_manual') }))
    await user.selectOptions(screen.getByRole('combobox'), 'snapmaker-u1')
    await user.type(screen.getByPlaceholderText(en('add.ip_placeholder')), '192.0.2.25')
    await user.type(screen.getByPlaceholderText(en('add.nick_placeholder')), 'Fixture U1')
    await user.click(screen.getByRole('button', { name: en('add.submit') }))

    expect(await screen.findByRole('heading', { name: en('access.request.title', { name: 'Fixture U1' }) })).toBeInTheDocument()
    const addedPrinter = vi.mocked(b3d.printers.save).mock.calls[0][0]
    expect(checkDaemon).toHaveBeenCalledWith(addedPrinter.id)
    expect(b3d.printers.enroll).not.toHaveBeenCalled()
    expect(b3d.printers.checkSshOpen).not.toHaveBeenCalled()
  })

  it('routes the Settings Enroll action for a fresh record to access request', async () => {
    const settingsPrinter = freshAccessFixture('fixture-settings-enroll')
    var { user, b3d } = renderApp({
      checkDaemon: vi.fn().mockResolvedValue({ isManaged: false, reach: 'alive-no-ssh', sshOpen: false, accessState: 'present-awaiting-access', ip: '192.0.2.23', networkInterfaces: [] }),
    }, [settingsPrinter])
    await user.click(screen.getByRole('button', { name: en('header.settings') }))
    await user.click(screen.getByRole('button', { name: en('set.printers') }))
    await user.click(await screen.findByRole('button', { name: en('printers.enroll') }, AFTER_THE_CONFIRMING_PROBE))

    expect(await screen.findByRole('heading', { name: en('access.request.title', { name: settingsPrinter.nick }) })).toBeInTheDocument()
    expect(b3d.printers.enroll).not.toHaveBeenCalled()
    expect(b3d.printers.checkSshOpen).not.toHaveBeenCalled()
  })

  it('keeps explicit enrollment available when the daemon is confirmed absent', async () => {
    const settingsPrinter = freshAccessFixture('fixture-absent-daemon')
    var { user, b3d } = renderApp({
      checkDaemon: vi.fn().mockResolvedValue({ isManaged: false, holdsDaemonAccess: false, reach: 'recoverable', sshOpen: true, accessState: 'daemon-absent', ip: settingsPrinter.ip, networkInterfaces: [] }),
    }, [settingsPrinter])
    await user.click(screen.getByRole('button', { name: en('header.settings') }))
    await user.click(screen.getByRole('button', { name: en('set.printers') }))
    await user.click(await screen.findByRole('button', { name: en('printers.enroll') }, AFTER_THE_CONFIRMING_PROBE))

    expect(await screen.findByRole('heading', { name: 'Enroll Fixture U1' })).toBeInTheDocument()
    await waitFor(() => expect(b3d.printers.enroll).toHaveBeenCalledWith(settingsPrinter.id, settingsPrinter.ip, settingsPrinter.adapter, FACTORY_LOGIN, undefined, false))
  })
})

describe('App flow: canceled access and re-enrollment choices', () => {
  it('canceling a pending access request does not enroll or probe SSH', async () => {
    var { user, b3d } = renderApp({
      checkDaemon: vi.fn().mockResolvedValue({ isManaged: false, reach: 'alive-no-ssh', sshOpen: false, accessState: 'present-awaiting-access', ip: '192.0.2.23', networkInterfaces: [] }),
    }, [freshAccessFixture('fixture-cancelled')], { request: vi.fn().mockResolvedValue({ ok: true }) })
    await user.click(await screen.findByRole('button', { name: en('banner.access_action') }))
    await user.click(screen.getByRole('button', { name: en('access.choice.steps_only') }))
    await screen.findByText(en('access.waiting.title'))
    await user.click(screen.getByRole('button', { name: en('access.cancel') }))

    expect(b3d.printers.enroll).not.toHaveBeenCalled()
    expect(b3d.printers.checkSshOpen).not.toHaveBeenCalled()
  })

  it('canceling the warned re-enroll path leaves the saved printer untouched', async () => {
    const staleAccessRecord = { ...freshAccessFixture('fixture-stale-client'), accessIdentity: 'fixture-client-identity' }
    var { user, b3d } = renderApp({
      checkDaemon: vi.fn().mockResolvedValue({ isManaged: false, reach: 'alive-no-ssh', sshOpen: false, accessState: 'identity-changed', ip: '192.0.2.23', networkInterfaces: [] }),
    }, [staleAccessRecord])
    await user.click(await screen.findByRole('button', { name: en('banner.access_action') }))
    await user.click(screen.getByRole('button', { name: en('access.reenroll.action') }))
    expect(await screen.findByText(en('access.reenroll.summary'))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: en('btn.cancel') }))

    expect(b3d.printers.enroll).not.toHaveBeenCalled()
    expect(b3d.printers.checkSshOpen).not.toHaveBeenCalled()
    expect(b3d.access.request).not.toHaveBeenCalled()
  })

  it('re-enrolls only after the destructive warning is confirmed', async () => {
    const staleAccessRecord = { ...freshAccessFixture('fixture-confirmed-reenroll'), accessIdentity: 'fixture-client-identity' }
    var { user, b3d } = renderApp({
      checkDaemon: vi.fn().mockResolvedValue({ isManaged: false, reach: 'alive-no-ssh', sshOpen: false, accessState: 'identity-changed', ip: staleAccessRecord.ip, networkInterfaces: [] }),
    }, [staleAccessRecord])
    await user.click(await screen.findByRole('button', { name: en('banner.access_action') }))
    await user.click(screen.getByRole('button', { name: en('access.reenroll.action') }))
    expect(await screen.findByText(en('access.reenroll.summary'))).toBeInTheDocument()
    expect(b3d.printers.enroll).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: en('access.reenroll.confirm') }))

    expect(await screen.findByRole('heading', { name: 'Enroll Fixture U1' })).toBeInTheDocument()
    await waitFor(() => expect(b3d.printers.enroll).toHaveBeenCalledWith(staleAccessRecord.id, staleAccessRecord.ip, staleAccessRecord.adapter, FACTORY_LOGIN, undefined, false))
  })

  it('a write-layer-intact printer offers Repair, and clicking it runs the daemon repair', async () => {
    var repair = vi.fn().mockResolvedValue(undefined)
    var { user } = renderApp({
      checkDaemon: vi.fn().mockResolvedValue({ isManaged: false, holdsDaemonAccess: true, reach: 'recoverable', sshOpen: true }),
      checkWriteLayer: vi.fn().mockResolvedValue(true),
      repair,
    })
    await user.click(await screen.findByRole('button', { name: en('banner.repair_action') }, AFTER_THE_CONFIRMING_PROBE))

    // The banner opens the window; nothing runs on the printer until the user says go on it.
    expect(repair).not.toHaveBeenCalled()
    await user.click(screen.getAllByRole('button', { name: 'Repair daemon' })[1])
    // Not forced: only the Force menu waives the refusal to put a printer back onto an older daemon.
    await waitFor(() => expect(repair).toHaveBeenCalledWith('printer-1', '192.0.2.1', FACTORY_LOGIN, false))
  })

  it('a post-OTA printer (write layer reset) offers Recover, not Repair, and Recover starts the re-enroll', async () => {
    var { user, b3d } = renderApp({
      checkDaemon: vi.fn().mockResolvedValue({ isManaged: false, holdsDaemonAccess: true, reach: 'recoverable', sshOpen: true }),
      checkWriteLayer: vi.fn().mockResolvedValue(false),
    })
    await screen.findByRole('button', { name: en('banner.recover_action') }, AFTER_THE_CONFIRMING_PROBE)
    expect(screen.queryByRole('button', { name: en('banner.repair_action') })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: en('banner.recover_action') }))
    expect(await screen.findByRole('heading', { name: /Recover Alpha/ })).toBeInTheDocument()
    await waitFor(() => expect(b3d.printers.enroll).toHaveBeenCalledWith('printer-1', '192.0.2.1', 'snapmaker-u1', FACTORY_LOGIN, undefined, false))
  })

  it('finishing the recovery re-enroll triggers a plugin recover (store.recover)', async () => {
    var recover = vi.fn().mockResolvedValue({ ok: true, results: [] })
    var { user, emit, b3d } = setup(<App />, {
      b3d: {
        store: { recover },
        printers: {
          load: vi.fn().mockResolvedValue([enrolledRecord]),
          checkDaemon: vi.fn().mockResolvedValue({ isManaged: false, holdsDaemonAccess: true, reach: 'recoverable', sshOpen: true }),
          checkWriteLayer: vi.fn().mockResolvedValue(false),
        },
      },
    })
    await user.click(await screen.findByRole('button', { name: en('banner.recover_action') }, AFTER_THE_CONFIRMING_PROBE))
    await waitFor(() => expect(b3d.printers.enroll).toHaveBeenCalled())

    act(() => emit.enrollProgress(makeEnrollEvent({ status: 'done', stepLabel: 'Finished', stepIndex: 13, totalSteps: 14 })))
    await user.click(await screen.findByRole('button', { name: 'Done' }))
    await waitFor(() => expect(recover).toHaveBeenCalledWith('printer-1', true))
  })
})

// Repair and uninstall run over SSH just as enrollment does. With root access off they must stop at the
// same root-access window enrollment shows, never open and fail on a raw connection error.
describe('App flow: repair and uninstall check root access first', () => {
  it('a repair with root access off shows the root-access window, and Retry opens the repair', async () => {
    var repair = vi.fn().mockResolvedValue(undefined)
    var { user } = renderApp({
      checkDaemon: vi.fn().mockResolvedValue({ isManaged: false, holdsDaemonAccess: true, reach: 'recoverable', sshOpen: true }),
      checkWriteLayer: vi.fn().mockResolvedValue(true),
      checkSshOpen: vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true),
      repair,
    })
    await user.click(await screen.findByRole('button', { name: en('banner.repair_action') }, AFTER_THE_CONFIRMING_PROBE))

    expect(await screen.findByText(en('enroll.ssh_closed_title'))).toBeInTheDocument()
    await act(async () => { await Promise.resolve() })
    expect(screen.queryByRole('heading', { name: 'Repair Alpha' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: en('enroll.ssh_retry') }))
    const repairWindow = (await screen.findByRole('heading', { name: 'Repair Alpha' })).closest('[role="dialog"]') as HTMLElement
    await user.click(within(repairWindow).getByRole('button', { name: 'Repair daemon' }))
    await waitFor(() => expect(repair).toHaveBeenCalledWith('printer-1', '192.0.2.1', FACTORY_LOGIN, false))
  })

  it('an uninstall with root access off shows the root-access window and removes nothing', async () => {
    var managedRecord = { ...enrolledRecord, status: 'managed' } as unknown as PrinterRecord
    var { user, b3d } = renderApp({
      checkDaemon: vi.fn().mockResolvedValue({ isManaged: true, holdsDaemonAccess: true, reach: 'managed', sshOpen: true }),
      checkSshOpen: vi.fn().mockResolvedValue(false),
    }, [managedRecord])
    await user.click(screen.getByRole('button', { name: en('header.settings') }))
    await user.click(screen.getByRole('button', { name: en('set.printers') }))
    await user.click(await screen.findByRole('button', { name: en('printers.uninstall') }))
    const uninstallConfirm = (await screen.findByText(en('printers.uninstall_title', { name: 'Alpha' }))).closest('[role="dialog"]') as HTMLElement
    await user.click(within(uninstallConfirm).getByRole('button', { name: en('printers.uninstall') }))

    expect(await screen.findByText(en('enroll.ssh_closed_title'))).toBeInTheDocument()
    expect(b3d.printers.checkSshOpen).toHaveBeenCalledWith('printer-1', '192.0.2.1')
    expect(b3d.printers.uninstall).not.toHaveBeenCalled()
  })
})

// Recovery, the updates and deactivation run over SSH too, so they stop at the same root-access window.
async function openPrintersSettings(user: ReturnType<typeof renderApp>['user']) {
  await user.click(screen.getByRole('button', { name: en('header.settings') }))
  await user.click(screen.getByRole('button', { name: en('set.printers') }))
}

// The row's Update menu sits next to its Deactivate button; other buttons named Update are on screen too.
async function chooseDeployItem(user: ReturnType<typeof renderApp>['user'], itemKey: string) {
  const printerActions = (await screen.findByRole('button', { name: en('printers.deactivate') })).parentElement as HTMLElement
  await user.click(within(printerActions).getByRole('button', { name: en('printers.deploy') }))
  await user.click(screen.getByRole('button', { name: en(itemKey) }))
}

describe('App flow: recovery, updates and deactivation check root access first', () => {
  it('a recovery with root access off shows the root-access window, and Retry opens the recovery', async () => {
    var { user, b3d } = renderApp({
      checkDaemon: vi.fn().mockResolvedValue({ isManaged: false, holdsDaemonAccess: true, reach: 'recoverable', sshOpen: true }),
      checkWriteLayer: vi.fn().mockResolvedValue(false),
      checkSshOpen: vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true),
    })
    await user.click(await screen.findByRole('button', { name: en('banner.recover_action') }, AFTER_THE_CONFIRMING_PROBE))

    expect(await screen.findByText(en('enroll.ssh_closed_title'))).toBeInTheDocument()
    expect(b3d.printers.enroll).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: en('enroll.ssh_retry') }))
    await waitFor(() => expect(b3d.printers.enroll).toHaveBeenCalledWith('printer-1', '192.0.2.1', 'snapmaker-u1', FACTORY_LOGIN, undefined, false))
  })

  it.each([
    { action: 'daemon update', itemKey: 'printers.update_daemon', call: 'updateDaemon' },
    { action: 'adapter update', itemKey: 'printers.update_jinni', call: 'updateJinni' },
  ] as const)('a $action with root access off shows the root-access window and runs nothing', async ({ itemKey, call }) => {
    var managedRecord = { ...enrolledRecord, status: 'managed' } as unknown as PrinterRecord
    var { user, b3d } = renderApp({
      checkDaemon: vi.fn().mockResolvedValue({ isManaged: true, holdsDaemonAccess: true, reach: 'managed', sshOpen: true }),
      checkSshOpen: vi.fn().mockResolvedValue(false),
    }, [managedRecord])
    await openPrintersSettings(user)
    await chooseDeployItem(user, itemKey)

    expect(await screen.findByText(en('enroll.ssh_closed_title'))).toBeInTheDocument()
    expect(b3d.printers.checkSshOpen).toHaveBeenCalledWith('printer-1', '192.0.2.1')
    expect(b3d.printers[call]).not.toHaveBeenCalled()
  })

  it('a deactivation with root access off shows the root-access window and runs nothing', async () => {
    var managedRecord = { ...enrolledRecord, status: 'managed' } as unknown as PrinterRecord
    var { user, b3d } = renderApp({
      checkDaemon: vi.fn().mockResolvedValue({ isManaged: true, holdsDaemonAccess: true, reach: 'managed', sshOpen: true }),
      checkSshOpen: vi.fn().mockResolvedValue(false),
    }, [managedRecord])
    await openPrintersSettings(user)
    await user.click(await screen.findByRole('button', { name: en('printers.deactivate') }))
    const deactivateConfirm = (await screen.findByText(en('printers.deactivate_title', { name: 'Alpha' }))).closest('[role="dialog"]') as HTMLElement
    await user.click(within(deactivateConfirm).getByRole('button', { name: en('printers.deactivate') }))

    expect(await screen.findByText(en('enroll.ssh_closed_title'))).toBeInTheDocument()
    expect(b3d.printers.deactivate).not.toHaveBeenCalled()
  })
})

describe('App flow: reactivation and the reboot check root access first', () => {
  it.each([
    { action: 'reactivation', actionKey: 'printers.reactivate', daemonAnswer: { switchedOff: true }, call: 'reactivate' },
    { action: 'reboot', actionKey: 'banner.reboot_action', daemonAnswer: { rebootRequired: ['unknown-reason'] }, call: 'reboot' },
  ] as const)('a $action with root access off shows the root-access window and runs nothing', async ({ actionKey, daemonAnswer, call }) => {
    var { user, b3d } = renderApp({
      checkDaemon: vi.fn().mockResolvedValue({ isManaged: true, holdsDaemonAccess: true, reach: 'managed', sshOpen: true, ...daemonAnswer }),
      checkSshOpen: vi.fn().mockResolvedValue(false),
    })
    await user.click(await screen.findByRole('button', { name: en(actionKey) }))

    expect(await screen.findByText(en('enroll.ssh_closed_title'))).toBeInTheDocument()
    expect(b3d.printers.checkSshOpen).toHaveBeenCalledWith('printer-1', '192.0.2.1')
    expect(b3d.printers[call]).not.toHaveBeenCalled()
  })
})

// The deactivation is saved before the window starts waiting on the printer's reboot, which can take
// minutes or never end. The printer list must say so right away, not only once the window closes.
describe('App flow: a deactivation waiting on the reboot', () => {
  it('shows the printer deactivated while the window still waits on the reboot', async () => {
    var managedRecord = { ...enrolledRecord, status: 'managed' } as unknown as PrinterRecord
    var { user, b3d, emit } = renderApp({ checkDaemon: vi.fn().mockResolvedValue({ isManaged: true, holdsDaemonAccess: true, reach: 'managed', sshOpen: true }) }, [managedRecord])
    await openPrintersSettings(user)
    await user.click(await screen.findByRole('button', { name: en('printers.deactivate') }))
    const deactivateConfirm = (await screen.findByText(en('printers.deactivate_title', { name: 'Alpha' }))).closest('[role="dialog"]') as HTMLElement
    await user.click(within(deactivateConfirm).getByRole('button', { name: en('printers.deactivate') }))
    const deactivateWindow = (await screen.findByRole('heading', { name: 'Deactivate Alpha' })).closest('[role="dialog"]') as HTMLElement
    await user.click(within(deactivateWindow).getByRole('button', { name: 'Deactivate' }))
    await waitFor(() => expect(b3d.printers.deactivate).toHaveBeenCalled())
    vi.mocked(b3d.printers.load).mockResolvedValue([{ ...managedRecord, status: 'deactivated', deactivated: true }] as unknown as PrinterRecord[])
    vi.mocked(b3d.printers.reboot).mockReturnValue(new Promise<never>(() => {}))

    act(() => emit.enrollProgress(makeEnrollEvent({ status: 'done', stepLabel: 'Removing boot hook', stepIndex: 1, totalSteps: 2 })))

    await waitFor(() => expect(b3d.printers.reboot).toHaveBeenCalled())
    expect(await screen.findByText(en('printers.deactivated_hint'))).toBeInTheDocument()
    expect(screen.getByText(en('banner.deactivated_hint'))).toBeInTheDocument()
    expect(deactivateWindow).toBeInTheDocument()
  })
})

describe('App flow: a managed printer whose plugin state drifted (group 5)', () => {
  it('shows the drift banner and recovers plugins on click', async () => {
    var recover = vi.fn().mockResolvedValue({ ok: true, results: [] })
    var managedRecord = { ...enrolledRecord, status: 'managed' } as unknown as PrinterRecord
    var { user } = setup(<App />, {
      b3d: { store: { recover }, printers: {
        load: vi.fn().mockResolvedValue([managedRecord]),
        checkDaemon: vi.fn().mockResolvedValue({ isManaged: true, holdsDaemonAccess: true, reach: 'managed', sshOpen: true, daemonDrift: [{ pluginId: 'spoolman', symlinkIssueCount: 2 }] }),
      } },
    })
    await user.click(await screen.findByRole('button', { name: en('banner.drift_action') }))
    await waitFor(() => expect(recover).toHaveBeenCalledWith('printer-1', true))
  })
})

// A repair the user forced can discover mid-run that the printer needs full recovery instead. Handing
// that recovery over unforced walks him straight back into the refusal he forced his way past, and no
// rendered test sees it, because the escalation is wired where the modal is mounted.
describe('App flow: a forced repair that escalates to recovery', () => {
  it('hands the recovery the same forced flag the repair was launched with', () => {
    var wiring = readFileSync('src/renderer/src/app/AppModals.tsx', 'utf8')

    expect(wiring).toContain('onEscalateRecovery={() => actions.handleRecoverPrinter(enrollModal.printer.id, enrollModal.forced)}')
  })

  it('rebuilds the printer forced, since the recovery it follows has already failed', () => {
    var wiring = readFileSync('src/renderer/src/app/AppModals.tsx', 'utf8')

    expect(wiring).toContain('onRebuildPrinter={() => actions.handleEnrollPrinter(enrollModal.printer.id, true)}')
  })
})

describe('App: the tabs a released build shows', () => {
  it('a dev run offers the Create tab next to the Store one', async () => {
    renderApp({})
    expect(await screen.findByRole('button', { name: new RegExp(en('mode.create')) })).toBeInTheDocument()
  })

  it('a released build shows no tab strip at all, since only the Store is left', async () => {
    vi.mocked(showsUnreleasedFeatures).mockReturnValue(false)
    renderApp({})
    await screen.findByText('Alpha')
    expect(screen.queryByRole('button', { name: new RegExp(en('mode.create')) })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: new RegExp(en('mode.store')) })).not.toBeInTheDocument()
  })
})

// Leaving Settings by opening a plugin must run the same steps as its close button (re-reading the
// workbench layout); the store reads the settings on its own too, so no rendered count can tell them apart.
describe('App: opening a plugin from the Auto-update settings', () => {
  it('closes Settings the same way its close button does', () => {
    var wiring = readFileSync('src/renderer/src/App.tsx', 'utf8')

    expect(wiring).toContain('onClose={closeSettings}')
    expect(wiring).toContain('onOpenPlugin={(pluginId) => { closeSettings(); openPluginPage(pluginId) }}')
  })
})

const U1_ICON = 'data:image/png;base64,iVBORw0KGgo='

// The main side holds an adapter's icon only once the catalog read has fetched it.
function adapterFetchedByCatalogRead() {
  const fetched = { byCatalogRead: false }
  function readCatalog() {
    fetched.byCatalogRead = true

    return Promise.resolve(makeCatalog([]))
  }
  function listAdapters() {
    return Promise.resolve(fetched.byCatalogRead ? [makeAdapterInfo({ icon: U1_ICON })] : [])
  }

  return { catalog: vi.fn(readCatalog), adaptersList: vi.fn(listAdapters) }
}

describe('App: the adapter icon of an enrolled printer', () => {
  it('shows the icon its adapter declares once the catalog read brings the adapter in', async () => {
    const { catalog, adaptersList } = adapterFetchedByCatalogRead()
    setup(<App />, { b3d: { printers: { load: vi.fn().mockResolvedValue([enrolledRecord]), adaptersList }, registry: { catalog } } })
    const trigger = (await screen.findByText('Alpha')).closest('button') as HTMLElement

    await waitFor(() => expect(trigger.querySelector('img')).toHaveAttribute('src', U1_ICON))
  })
})
