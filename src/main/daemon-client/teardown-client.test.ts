// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('./transport', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./transport')>()),
  doRequest: vi.fn(),
}))

import { doRequest } from './transport'
import { teardownDaemon } from './packages-client'
import type { PrinterRecord } from '../printers'

const PRINTER = { ip: '203.0.113.7', daemonCert: 'C', daemonToken: 'T' } as unknown as PrinterRecord

describe('tearing the daemon down', () => {
  beforeEach(() => {
    vi.mocked(doRequest).mockReset()
    vi.mocked(doRequest).mockResolvedValue('{"ok": true}')
  })

  it('sends the same bodiless request as before when settings and data stay', async () => {
    await teardownDaemon(PRINTER)

    const [, method, path, body] = vi.mocked(doRequest).mock.calls[0]
    expect([method, path, body]).toEqual(['POST', '/teardown', undefined])
  })

  it('asks the daemon to remove settings and data when the user chose it', async () => {
    await teardownDaemon(PRINTER, true)

    const [, method, path, body, contentType] = vi.mocked(doRequest).mock.calls[0]
    expect([method, path, contentType]).toEqual(['POST', '/teardown', 'application/json'])
    expect(JSON.parse(String(body))).toEqual({ remove_data: true })
  })
})
