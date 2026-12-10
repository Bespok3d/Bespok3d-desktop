// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'

vi.mock('../printers', () => ({ checkDaemon: vi.fn() }))
vi.mock('../adapter-sandbox', () => import('../adapters/adapter-run.test.helpers'))
vi.mock('../ssh', () => import('../adapters/adapter-run.test.helpers'))

import { daemonLogTail, formatDaemonStartFailure, waitForDaemon, waitForRunDaemon } from './daemon-log'
import { checkDaemon } from '../printers'
import { connect, fakeCommandAnswers, fakeSessions, resetAdapterRunFakes } from '../adapters/adapter-run.test.helpers'
import { openFakeRun } from '../adapters/fake-run.test.helpers'

const ADAPTER_LOG_TAIL = "tail -200 '/opt/acme/b3d/logs/daemon.log' 2>/dev/null || true"

beforeEach(() => {
  resetAdapterRunFakes()
})

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('formatDaemonStartFailure', () => {
  it('returns the bare message when the log tail is empty', () => {
    expect(formatDaemonStartFailure('')).toBe('Daemon did not start within the expected time')
  })

  it('returns the bare message when the log tail is whitespace only', () => {
    expect(formatDaemonStartFailure('   \n\t  ')).toBe('Daemon did not start within the expected time')
  })

  it('appends the trimmed tail under a labelled separator when content is present', () => {
    const tailContent = 'Traceback (most recent call last):\nFile "daemon.py"\nImportError: missing module'
    const formatted = formatDaemonStartFailure(`\n${tailContent}\n\n`)
    expect(formatted).toContain('Daemon did not start within the expected time')
    expect(formatted).toContain('--- daemon.log (last 200 lines) ---')
    expect(formatted).toContain('ImportError: missing module')
    expect(formatted).not.toMatch(/---\n\n/)
  })
})

describe('waitForDaemon', () => {
  it('resolves as soon as the daemon answers', async () => {
    vi.mocked(checkDaemon).mockResolvedValue(true)
    await expect(waitForDaemon('192.0.2.5', undefined, 1)).resolves.toBeUndefined()
  })

  it('throws with the captured log tail when the daemon never answers', async () => {
    vi.mocked(checkDaemon).mockResolvedValue(false)
    await expect(waitForDaemon('192.0.2.5', async () => 'ImportError: boom', 1)).rejects.toThrow(/ImportError: boom/)
  })
})

describe('the daemon log tail', () => {
  it('reads the last lines of the log the adapter names, and never fails on a missing file', async () => {
    const session = await connect({ host: '192.0.2.5', port: 22, user: 'root', password: 'pw' })
    await daemonLogTail(session, '/opt/acme/b3d/logs/daemon.log')
    session.close()

    expect(fakeSessions[0].commands).toEqual([ADAPTER_LOG_TAIL])
  })

  it('shows the adapter\'s log, read on the app\'s own session, when the daemon never answers', async () => {
    vi.mocked(checkDaemon).mockResolvedValue(false)
    fakeCommandAnswers.set(ADAPTER_LOG_TAIL, 'OSError: address in use')
    const run = await openFakeRun([], { printerId: 'p-1', ip: '192.0.2.77' })
    vi.useFakeTimers()
    const waited = expect(waitForRunDaemon(run)).rejects.toThrow(/OSError: address in use/)
    await vi.runAllTimersAsync()

    await waited
    run.close()
    expect(checkDaemon).toHaveBeenCalledWith('192.0.2.77')
    expect(fakeSessions.at(-1)?.closed).toBe(true)
  })
})
