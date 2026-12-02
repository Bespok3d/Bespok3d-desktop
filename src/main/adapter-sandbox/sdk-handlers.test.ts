// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { Readable } from 'stream'

import { describe, expect, it, vi, type Mock } from 'vitest'

import { fakeSshSession } from './fake-ssh-session'
import { CLIENT_TEXT_LIMIT, handleSdkCall, type SdkHost } from './sdk-handlers'

const PRINTER_IP = '192.0.2.10'

function fakeHost(): SdkHost & { session: ReturnType<typeof fakeSshSession> } {
  const session = fakeSshSession(PRINTER_IP)

  return {
    session,
    currentSession: () => session,
    waitBack: vi.fn(async () => ({ ip: '192.0.2.11' })),
    packageFiles: {
      // A pooled Buffer: a small Buffer.from shares one large memory block with other buffers.
      read: vi.fn(async () => Buffer.from('package bytes')),
      list: vi.fn(async () => ['a.cfg', 'b.cfg']),
    },
    daemonPackage: { read: vi.fn(async () => Buffer.from('daemon bytes')) },
    onProgress: vi.fn(),
    onLog: vi.fn(),
  }
}

// Everything a call can do to the printer or the app: a refused call must have done none of it.
function hostEffects(host: ReturnType<typeof fakeHost>): Mock[] {
  const { session } = host

  return [session.exec, session.execWithInput, session.getContent, session.putContent, session.putBytes, host.onProgress as Mock, host.onLog as Mock]
}

async function streamText(input: Readable): Promise<string> {
  const chunks = await input.toArray()

  return Buffer.concat(chunks).toString()
}

describe('SDK call handlers: printer and package access', () => {
  it('runs a command on the job printer session', async () => {
    const host = fakeHost()

    await expect(handleSdkCall(host, 'printer.exec', ['uname -a'])).resolves.toBe(`ran uname -a on ${PRINTER_IP}`)
  })

  it('pipes the given bytes to a command', async () => {
    const host = fakeHost()
    await handleSdkCall(host, 'printer.execWithInput', ['tar -x', new TextEncoder().encode('archive')])
    const [command, input] = host.session.execWithInput.mock.calls[0] ?? []

    expect(command).toBe('tar -x')
    expect(await streamText(input as Readable)).toBe('archive')
  })

  it('writes text as text and bytes as bytes', async () => {
    const host = fakeHost()
    await handleSdkCall(host, 'printer.write', ['/tmp/a.cfg', 'text'])
    await handleSdkCall(host, 'printer.write', ['/tmp/b.bin', new Uint8Array([1, 2, 3])])

    expect(host.session.putContent).toHaveBeenCalledWith('/tmp/a.cfg', 'text')
    expect(host.session.putBytes).toHaveBeenCalledWith('/tmp/b.bin', Buffer.from([1, 2, 3]))
  })

  it('returns package bytes as a fresh copy that carries nothing else from memory', async () => {
    const host = fakeHost()
    const bytes = (await handleSdkCall(host, 'package.read', ['etc/config.cfg'])) as Uint8Array

    expect(new TextDecoder().decode(bytes)).toBe('package bytes')
    expect(bytes.buffer.byteLength).toBe(bytes.byteLength)
  })
})

describe('SDK call handlers: argument checks', () => {
  it.each([
    ['printer.exec', [42]],
    ['printer.read', []],
    ['printer.write', ['/tmp/a', { length: 3 }]],
    ['printer.execWithInput', ['cat', 'not bytes']],
    ['log', ['debug', 'text']],
    ['progress', ['hint', Number.NaN]],
    ['progress', ['hint', 1.5]],
    ['progress', ['hint', -0.1]],
  ] as const)('refuses %s with bad arguments', async (method, args) => {
    const host = fakeHost()

    await expect(handleSdkCall(host, method, args)).rejects.toThrow(`Bad arguments for ${method}`)
    hostEffects(host).forEach((effect) => expect(effect).not.toHaveBeenCalled())
  })
})

describe('SDK call handlers: package paths', () => {
  it.each([
    ['package.read', '/etc/shadow'],
    ['package.read', '../other-plugin/key.pem'],
    ['package.read', 'wheels/../../secret'],
    ['package.list', '..'],
    ['package.list', 'wheels\\..\\..'],
    ['daemonPackage.read', 'wheels/a.whl\0'],
  ] as const)('refuses %s of %j, which leaves the package', async (method, packagePath) => {
    const host = fakeHost()

    await expect(handleSdkCall(host, method, [packagePath])).rejects.toThrow(`Bad arguments for ${method}`)
    expect(host.packageFiles.read).not.toHaveBeenCalled()
    expect(host.packageFiles.list).not.toHaveBeenCalled()
    expect(host.daemonPackage.read).not.toHaveBeenCalled()
  })

  it('passes a path inside the package through', async () => {
    const host = fakeHost()
    await handleSdkCall(host, 'package.list', ['wheels..old/v2'])

    expect(host.packageFiles.list).toHaveBeenCalledWith('wheels..old/v2')
  })
})

describe('SDK call handlers: progress and log', () => {
  it('cuts progress and log text to the client text limit', async () => {
    const host = fakeHost()
    const floodText = 'x'.repeat(CLIENT_TEXT_LIMIT + 1)
    await handleSdkCall(host, 'progress', [floodText])
    await handleSdkCall(host, 'log', ['info', floodText])

    expect(host.onProgress).toHaveBeenCalledWith('x'.repeat(CLIENT_TEXT_LIMIT), undefined)
    expect(host.onLog).toHaveBeenCalledWith('info', 'x'.repeat(CLIENT_TEXT_LIMIT))
  })

  it('passes progress and log lines to the app', async () => {
    const host = fakeHost()
    await handleSdkCall(host, 'progress', ['Uploading', 0.5])
    await handleSdkCall(host, 'log', ['warn', 'slow link'])

    expect(host.onProgress).toHaveBeenCalledWith('Uploading', 0.5)
    expect(host.onLog).toHaveBeenCalledWith('warn', 'slow link')
  })
})
