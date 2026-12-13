// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('https', () => ({
  Agent: class { constructor(_opts: unknown) { void _opts } },
  request: vi.fn(),
}))

import { request as httpsRequest } from 'https'
import { doRequest, doRequestBytes, setAddressResolver, DaemonHttpError } from './transport'
import type { PrinterRecord } from '../printers'
import { CODED_REFUSALS_HEADER } from '@bespok3d/contract'

// A fake request that either errors (transport failure) or returns a 200 body, captured per host so we
// can assert which address each attempt hit.
function fakeRequest(outcomes: Record<string, { error?: Error; body?: string; bytes?: Buffer; status?: number }>): void {
  vi.mocked(httpsRequest).mockImplementation((options: unknown, onResponse?: unknown) => {
    const host = (options as { hostname: string }).hostname
    const handlers: Record<string, (arg?: unknown) => void> = {}
    function emitResponse(outcome: { error?: Error; body?: string; bytes?: Buffer; status?: number }): void {
      const resHandlers: Record<string, (chunk?: unknown) => void> = {}
      const res = { statusCode: outcome.status ?? 200, on: (event: string, cb: (chunk?: unknown) => void) => { resHandlers[event] = cb } }
      ;(onResponse as (response: unknown) => void)(res)
      queueMicrotask(() => { resHandlers.data?.(outcome.bytes ?? Buffer.from(outcome.body ?? '')); resHandlers.end?.() })
    }
    const req = {
      on: (event: string, cb: (arg?: unknown) => void) => { handlers[event] = cb },
      setTimeout: () => {},
      write: () => {},
      end: () => {
        const outcome = outcomes[host] ?? { error: new Error('refused') }
        if (outcome.error) queueMicrotask(() => handlers.error?.(outcome.error))
        else emitResponse(outcome)
      },
      destroy: (err: Error) => handlers.error?.(err),
    }

    return req as never
  })
}

const record = { id: 'p1', ip: '192.0.2.109', daemonCert: 'C', daemonToken: 'T' } as unknown as PrinterRecord

describe('doRequest re-resolves and retries a moved printer', () => {
  beforeEach(() => { vi.mocked(httpsRequest).mockReset(); setAddressResolver(async () => '') })

  it('follows the printer to its live IP and retries when the recorded IP is unreachable', async () => {
    fakeRequest({ '192.0.2.109': { error: new Error('connect ECONNREFUSED') }, '192.0.2.66': { body: 'ok' } })
    setAddressResolver(async () => '192.0.2.66')
    await expect(doRequest(record, 'GET', '/status')).resolves.toBe('ok')
  })

  // Without the header the daemon sends the English sentence alone, so the user's language is lost.
  it('tells the daemon it reads coded refusals', async () => {
    fakeRequest({ '192.0.2.109': { body: 'ok' } })
    await doRequest(record, 'GET', '/status')
    expect(vi.mocked(httpsRequest)).toHaveBeenCalledWith(
      expect.objectContaining({ headers: expect.objectContaining({ [CODED_REFUSALS_HEADER]: '1' }) }), expect.any(Function))
  })

  it('does not retry a real HTTP error (the daemon answered)', async () => {
    fakeRequest({ '192.0.2.109': { status: 409, body: '{"detail":"blocked"}' } })
    const resolver = vi.fn(async () => '192.0.2.66')
    setAddressResolver(resolver)
    await expect(doRequest(record, 'POST', '/x')).rejects.toBeInstanceOf(DaemonHttpError)
    expect(resolver).not.toHaveBeenCalled()
  })

  it('gives up (no retry loop) when no better address is found', async () => {
    fakeRequest({ '192.0.2.109': { error: new Error('host is down') } })
    setAddressResolver(async () => '192.0.2.109') // same address: nothing better to try
    await expect(doRequest(record, 'GET', '/status')).rejects.toThrow(/host is down/)
  })
})

// A backup archive is gzip: bytes that are not valid UTF-8 and must reach the file exactly as sent.
describe('doRequestBytes hands over a file the daemon sent', () => {
  const gzipHeader = Buffer.from([0x1f, 0x8b, 0x08, 0x00, 0xff, 0xfe])

  beforeEach(() => { vi.mocked(httpsRequest).mockReset(); setAddressResolver(async () => '') })

  it('returns the bytes undecoded', async () => {
    fakeRequest({ '192.0.2.109': { bytes: gzipHeader } })
    await expect(doRequestBytes(record, '/plugins/camera/data-archive', 1000)).resolves.toEqual(gzipHeader)
  })

  it('follows a moved printer like every other request', async () => {
    fakeRequest({ '192.0.2.109': { error: new Error('connect ECONNREFUSED') }, '192.0.2.66': { bytes: gzipHeader } })
    setAddressResolver(async () => '192.0.2.66')
    await expect(doRequestBytes(record, '/plugins/camera/data-archive', 1000)).resolves.toEqual(gzipHeader)
  })

  it('still raises the daemon refusal with its detail', async () => {
    fakeRequest({ '192.0.2.109': { status: 404, body: '{"detail":{"error":"no-data","plugin_id":"camera"}}' } })
    await expect(doRequestBytes(record, '/plugins/camera/data-archive', 1000)).rejects.toMatchObject({ statusCode: 404, detail: { error: 'no-data' } })
  })
})
