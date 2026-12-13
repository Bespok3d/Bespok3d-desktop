// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment node
import { EventEmitter } from 'events'
import { afterEach, describe, expect, it, vi } from 'vitest'

const sockets: MockSocket[] = []

class MockSocket extends EventEmitter {
  closed = false
  readonly OPEN = 1
  readyState = 0
  ping = vi.fn()
  constructor() {
    super()
    sockets.push(this)
  }

  close(): void {
    this.closed = true
    this.readyState = 3
  }

  open(): void {
    this.readyState = this.OPEN
    this.emit('open')
  }
}

vi.mock('ws', () => ({
  default: vi.fn(function createMockSocket() {
    return new MockSocket()
  }),
}))
vi.mock('../client', () => ({ makeAgent: vi.fn(() => ({})) }))

import WebSocket from 'ws'
import { watchInstallProgress, parseEvent, batchEventFrom, phaseStepOf } from './install-progress'
import { printerSaysItIsAtWork } from '../printer-at-work'
import daemonContract from '@bespok3d/contract/fixtures/daemon-contract.json'
import type { BatchProgressEvent } from './install-progress'
import type { InstallLogPhase } from '@bespok3d/contract'
import { CODED_REFUSALS_HEADER, codedRefusal } from '@bespok3d/contract'

afterEach(() => {
  sockets.length = 0
  vi.clearAllMocks()
})

function okPhase(id: string, label: string): InstallLogPhase {
  return { id, label, ok: true, items: [] }
}

describe('parseEvent', () => {
  it('parses a phase event', () => {
    const phase = okPhase('extract', 'Unpack')
    const data = Buffer.from(JSON.stringify({ type: 'phase', phase }))
    expect(parseEvent(data)).toEqual({ type: 'phase', phase })
  })

  it('parses a done event with ok and error', () => {
    const data = Buffer.from(JSON.stringify({ type: 'done', ok: false, error: 'boom' }))
    expect(parseEvent(data)).toEqual({ type: 'done', ok: false, error: 'boom' })
  })

  it('returns null for an unknown shape or malformed JSON', () => {
    expect(parseEvent(Buffer.from('{"type":"noise"}'))).toBeNull()
    expect(parseEvent(Buffer.from('not json'))).toBeNull()
  })
})

function rendererEventOf(daemonEvent: unknown): BatchProgressEvent | null {
  const parsed = parseEvent(Buffer.from(JSON.stringify(daemonEvent)))

  return parsed && batchEventFrom(parsed)
}

// The daemon generates this sample from the code that publishes the feed, so a field renamed on
// either side fails here, the way a plugin turn ended included.
describe('the install-progress feed the daemon publishes', () => {
  it('reaches the renderer whole, so a plugin the printer left out is shown as skipped', () => {
    expect(daemonContract.install_progress.map(rendererEventOf)).toEqual([
      { type: 'plan', ids: ['spoolman', 'zerotier'] },
      { type: 'plugin', pluginId: 'spoolman', index: 0, total: 2 },
      { type: 'phase', step: { phaseId: 'extract', phaseLabel: 'Unpack package', ok: true } },
      { type: 'outcome', pluginId: 'spoolman', ok: true, skipped: false },
      { type: 'plugin', pluginId: 'zerotier', index: 1, total: 2 },
      { type: 'outcome', pluginId: 'zerotier', ok: false, skipped: true },
      { type: 'plugin', pluginId: '(services)', index: 2, total: 2 },
    ])
  })
})

// The window names the phase in the user's language, so the step carries the phase id and no English
// sentence is built here.
describe('phaseStepOf', () => {
  it('names an ok phase by its id, with its printer label kept for a phase the app does not know', () => {
    expect(phaseStepOf(okPhase('symlinks', 'Symlinks'))).toEqual({ phaseId: 'symlinks', phaseLabel: 'Symlinks', ok: true })
  })

  it('carries the failing item output on a failed phase', () => {
    const phase: InstallLogPhase = {
      id: 'start', label: 'Start', ok: false,
      items: [{ label: 'restart klipper', ok: false, output: 'klipper did not come back' }],
    }
    expect(phaseStepOf(phase)).toEqual({ phaseId: 'start', phaseLabel: 'Start', ok: false, output: 'klipper did not come back' })
  })

  it('carries no output when the failing item printed none', () => {
    const phase: InstallLogPhase = { id: 'start', label: 'Start', ok: false, items: [{ label: 'restart klipper', ok: false, output: '' }] }
    expect(phaseStepOf(phase)).toEqual({ phaseId: 'start', phaseLabel: 'Start', ok: false })
  })

  it('passes a printer refusal on whole, so the step line can say it in the user language', () => {
    const refusal = codedRefusal('kernel_modules_unsupported', { script: 'S50usb' }, 'S50usb: kernel modules not supported on this printer')
    const phase: InstallLogPhase = { id: 'kmodules', label: 'Kernel modules', ok: false, items: [{ label: 'load', ok: false, output: refusal }] }
    expect(phaseStepOf(phase)).toEqual({ phaseId: 'kmodules', phaseLabel: 'Kernel modules', ok: false, output: refusal })
  })
})

describe('watchInstallProgress', () => {
  it('resolves immediately with a no-op close when the printer has no cert/token', async () => {
    const close = await watchInstallProgress({ id: 'printer-1', ip: '192.0.2.1' }, vi.fn())
    expect(sockets).toHaveLength(0)
    expect(() => close()).not.toThrow()
  })

  it('forwards phase events once the socket is open', async () => {
    const onEvent = vi.fn()
    const ready = watchInstallProgress({ id: 'printer-1', ip: '192.0.2.1', daemonCert: 'C', daemonToken: 'T' }, onEvent)
    sockets[0].open()
    const close = await ready
    const phase = okPhase('dirs', 'Dirs')
    sockets[0].emit('message', Buffer.from(JSON.stringify({ type: 'phase', phase })))
    expect(onEvent).toHaveBeenCalledWith({ type: 'phase', phase })
    close()
  })

  it('degrades to a no-op close on a socket error (old daemon without the route)', async () => {
    const close = watchInstallProgress({ id: 'printer-1', ip: '192.0.2.1', daemonCert: 'C', daemonToken: 'T' }, vi.fn())
    sockets[0].emit('error', new Error('no route'))
    await expect(close).resolves.toBeTypeOf('function')
    expect(sockets[0].closed).toBe(true)
  })

  it('gives up opening the feed after a bounded wait, so a printer dropping packets cannot hold the install back', async () => {
    const close = watchInstallProgress({ id: 'printer-1', ip: '192.0.2.1', daemonCert: 'C', daemonToken: 'T' }, vi.fn())
    sockets[0].emit('error', new Error('Opening handshake has timed out'))
    await close

    expect(vi.mocked(WebSocket)).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ handshakeTimeout: 10_000 }))
  })

  it('tells the daemon it reads coded refusals, so a refused step keeps the user\'s language', async () => {
    const close = watchInstallProgress({ id: 'printer-1', ip: '192.0.2.1', daemonCert: 'C', daemonToken: 'T' }, vi.fn())
    sockets[0].emit('error', new Error('no route'))
    await close

    expect(vi.mocked(WebSocket)).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ headers: { [CODED_REFUSALS_HEADER]: '1' } }))
  })
})

describe('a recovery plan announced by the printer', () => {
  it('reaches the renderer as the plan its rows are drawn from', () => {
    const data = Buffer.from(JSON.stringify({ type: 'plan', ids: ['rfid-ntag', 'spoolman'] }))
    const parsed = parseEvent(data)

    expect(parsed).toEqual({ type: 'plan', ids: ['rfid-ntag', 'spoolman'] })
    expect(batchEventFrom(parsed!)).toEqual({ type: 'plan', ids: ['rfid-ntag', 'spoolman'] })
  })
})

const feedTarget = { id: 'printer-1', ip: '192.0.2.1', daemonCert: 'C', daemonToken: 'T' }

function frame(event: object): Buffer {
  return Buffer.from(JSON.stringify(event))
}

async function openFeed(): Promise<() => void> {
  const ready = watchInstallProgress(feedTarget, vi.fn())
  sockets[0].open()

  return ready
}

describe('what the feed says about the printer being at work', () => {
  afterEach(() => vi.useRealTimers())

  it('says nothing before the printer starts a run', async () => {
    const close = await openFeed()
    expect(printerSaysItIsAtWork('printer-1')).toBe(false)
    close()
  })

  it('says the printer is at work from the first event of a run until its done', async () => {
    const close = await openFeed()
    sockets[0].emit('message', frame({ type: 'plugin', plugin_id: '(services)', index: 2, total: 2 }))
    expect(printerSaysItIsAtWork('printer-1')).toBe(true)
    expect(printerSaysItIsAtWork('another-printer')).toBe(false)

    sockets[0].emit('message', frame({ type: 'done', ok: true }))
    expect(printerSaysItIsAtWork('printer-1')).toBe(false)
    close()
  })

  it('stops vouching for the printer once the feed closes', async () => {
    const close = await openFeed()
    sockets[0].emit('message', frame({ type: 'plan', ids: ['spoolman'] }))
    close()
    expect(printerSaysItIsAtWork('printer-1')).toBe(false)
  })

  it('stops vouching for a printer that went silent, and pings it so a live one never does', async () => {
    vi.useFakeTimers()
    const close = await openFeed()
    sockets[0].emit('message', frame({ type: 'plan', ids: ['spoolman'] }))

    vi.advanceTimersByTime(30000)
    expect(sockets[0].ping).toHaveBeenCalledTimes(2)
    sockets[0].emit('pong')
    vi.advanceTimersByTime(30000)
    expect(printerSaysItIsAtWork('printer-1')).toBe(true)

    vi.advanceTimersByTime(30000)
    expect(printerSaysItIsAtWork('printer-1')).toBe(false)
    close()
  })
})
