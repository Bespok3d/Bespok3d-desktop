// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A recording SSH session for the sandbox tests: no network, every call is a spy.
import { vi, type Mock } from 'vitest'

import type { SshSession } from '../ssh'

export interface FakeSshSession extends SshSession {
  exec: Mock<SshSession['exec']>
  execWithInput: Mock<SshSession['execWithInput']>
  getContent: Mock<SshSession['getContent']>
  putContent: Mock<SshSession['putContent']>
  putBytes: Mock<SshSession['putBytes']>
  close: Mock<SshSession['close']>
}

export function fakeSshSession(host: string): FakeSshSession {
  return {
    host,
    exec: vi.fn(async (command: string) => `ran ${command} on ${host}`),
    execWithInput: vi.fn(async () => ''),
    getContent: vi.fn(async (remotePath: string) => `content of ${remotePath}`),
    putContent: vi.fn(async () => undefined),
    putBytes: vi.fn(async () => undefined),
    close: vi.fn(),
  }
}
