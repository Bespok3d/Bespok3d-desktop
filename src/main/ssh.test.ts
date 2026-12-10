// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { connect, shellQuote } from './ssh'
import { SUDO_PROBE_COMMAND } from './ssh-escalation-scripts'

const ssh2Calls = vi.hoisted(() => ({ connectConfigs: [] as Record<string, unknown>[], execCommands: [] as string[], sftpOpened: 0 }))

vi.mock('ssh2', async () => {
  const { EventEmitter } = await import('events')

  // Connects at once; SFTP reads answer with fixed text; exec is refused, so an escalated read fails.
  class Client extends EventEmitter {
    connect(config: Record<string, unknown>): void {
      ssh2Calls.connectConfigs.push(config)
      setImmediate(() => this.emit('ready'))
    }

    sftp(callback: (sftpError: undefined, sftp: unknown) => void): void {
      ssh2Calls.sftpOpened += 1
      callback(undefined, { readFile: (_path: string, _encoding: string, done: (readError: undefined, data: string) => void) => done(undefined, 'file text') })
    }

    exec(command: string, _options: unknown, callback: (execError: Error) => void): void {
      ssh2Calls.execCommands.push(command)
      callback(new Error('exec refused'))
    }

    end(): void {}
  }

  return { Client }
})

beforeEach(() => {
  ssh2Calls.connectConfigs = []
  ssh2Calls.execCommands = []
  ssh2Calls.sftpOpened = 0
})

describe('shellQuote', () => {
  it('wraps a plain path in single quotes', () => {
    expect(shellQuote('/userdata/bespok3d/auth')).toBe("'/userdata/bespok3d/auth'")
  })

  it('keeps shell metacharacters inert inside the quotes', () => {
    expect(shellQuote('a;rm -rf / $(whoami)')).toBe("'a;rm -rf / $(whoami)'")
  })

  it('escapes an embedded single quote so it cannot break out', () => {
    expect(shellQuote("it's")).toBe("'it'\\''s'")
  })
})

describe('connect', () => {
  it('keeps the U1 login: root password over SSH, files over SFTP', async () => {
    const session = await connect({ host: '10.0.0.5', port: 22, user: 'root', password: 'snapmaker' })

    expect(ssh2Calls.connectConfigs[0]).toMatchObject({ host: '10.0.0.5', port: 22, username: 'root', password: 'snapmaker' })
    expect(ssh2Calls.connectConfigs[0]).not.toHaveProperty('privateKey')
    expect(await session.getContent('/home/lava/printer_data/config/printer.cfg')).toBe('file text')
    expect(ssh2Calls.sftpOpened).toBe(1)
  })

  it('moves files through root commands, not SFTP, when the login escalates', async () => {
    const session = await connect({
      host: '10.0.0.6', port: 22, user: 'pi', password: 'pi-secret', access: { loginKind: 'password', escalation: 'sudo' },
    })

    await expect(session.getContent('/etc/hostname')).rejects.toThrow('exec refused')
    expect(ssh2Calls.execCommands).toEqual([SUDO_PROBE_COMMAND])
    expect(ssh2Calls.sftpOpened).toBe(0)
  })

  it('refuses a su login with no root password before connecting', async () => {
    const suLogin = { host: '10.0.0.7', port: 22, user: 'pi', password: 'pi-secret' }

    await expect(connect({ ...suLogin, access: { loginKind: 'password', escalation: 'su' } }))
      .rejects.toThrow('su - needs the root password')
    expect(ssh2Calls.connectConfigs).toHaveLength(0)
  })
})
