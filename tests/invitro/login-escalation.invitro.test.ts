// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { createHash, randomBytes } from 'crypto'
import { Readable } from 'stream'
import { format } from 'util'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { connect as connectLikeAnAdapter } from '@adapter-sdk'
import { connect, shellQuote } from '../../src/main/ssh'
import type { SshConnectOptions, SshSession } from '../../src/main/ssh'
import type { RootEscalation } from '../../src/main/printers/ssh-login'
import { stopContainer } from './fake-device'
import { openDroppableLink } from './escalation-host/droppable-link'
import {
  authorizeKeys, hostFilesHolding, hostLog, makeLoginKeys, makeSecret, removeLoginKeys, setLoginPasswords,
  startEscalationHost,
} from './escalation-host/host'
import type { LoginKeys } from './escalation-host/host'

// Every way to log in, crossed with every way to become root, against a real sshd with real sudo and
// su: each pair must run commands as root and feed stdin through byte for byte, the staged stdin file
// must never outlive its command, and no password or passphrase may surface anywhere. Requires Docker
// (run via scripts/invitro.sh).

const HOST = '127.0.0.1'
const PORT = 2250
const SSH_READY_ATTEMPTS = 40
const POLL_INTERVAL_MS = 250
const POLL_ATTEMPTS = 80
const HELD_COMMAND_SECONDS = 30
const NOISE_BYTES = 512 * 1024

const passwordByUser: Record<string, string> = {
  root: makeSecret('root'), sudoer: makeSecret('sudoer'), nopass: makeSecret('nopass'), suer: makeSecret('suer'),
}
const lockedKeyPassphrase = makeSecret('passphrase')
const wrongPassword = makeSecret('wrong-password')
const wrongPassphrase = makeSecret('wrong-passphrase')
const SECRETS = [
  ...Object.entries(passwordByUser).map(([user, value]) => ({ label: `${user} password`, value })),
  { label: 'key passphrase', value: lockedKeyPassphrase },
  { label: 'wrong password', value: wrongPassword },
  { label: 'wrong passphrase', value: wrongPassphrase },
]

interface EscalationAccount { user: string; escalation: RootEscalation; sudoAsksPassword: boolean }
type LoginMode = 'password' | 'key' | 'key with passphrase'
interface Settled { succeeded: boolean; failure: unknown }

const ROOT_ACCOUNT: EscalationAccount = { user: 'root', escalation: 'none', sudoAsksPassword: false }
const SUDO_ACCOUNT: EscalationAccount = { user: 'sudoer', escalation: 'sudo', sudoAsksPassword: true }
const NOPASS_ACCOUNT: EscalationAccount = { user: 'nopass', escalation: 'sudo', sudoAsksPassword: false }
const SU_ACCOUNT: EscalationAccount = { user: 'suer', escalation: 'su', sudoAsksPassword: false }
const ACCOUNTS = [ROOT_ACCOUNT, SUDO_ACCOUNT, NOPASS_ACCOUNT, SU_ACCOUNT]
const ESCALATED_ACCOUNTS = ACCOUNTS.filter((account) => account.escalation !== 'none')
const LOGIN_MODES: LoginMode[] = ['password', 'key', 'key with passphrase']
const CELLS = LOGIN_MODES.flatMap((mode) => ACCOUNTS.map((account) => ({ mode, account })))

const TEXT_SAMPLE = 'tab\tcr\rlf\ncrlf\r\nnul\u0000esc\u001b del\u007f bell\u0007 èé 中文 \u{1F5A8}\u{FE0F} end'
const LARGE_TEXT = 'é中\u{1F5A8}'.repeat(120000)
const ALL_BYTE_VALUES = Buffer.from(Array.from({ length: 256 }, (_, byteValue) => byteValue))
const CONSOLE_METHODS = ['log', 'info', 'warn', 'error', 'debug'] as const

const harness = {
  container: '',
  keys: null as LoginKeys | null,
  observer: null as SshSession | null,
  consoleSpies: [] as Array<{ mock: { calls: unknown[][] }; mockRestore: () => void }>,
  observedErrors: [] as unknown[],
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((done) => setTimeout(done, milliseconds))
}

async function waitUntil(condition: () => boolean | Promise<boolean>, attemptsLeft: number): Promise<boolean> {
  if (await condition()) return true
  if (attemptsLeft <= 0) return false
  await delay(POLL_INTERVAL_MS)

  return waitUntil(condition, attemptsLeft - 1)
}

// sshd takes a moment to accept connections after the container starts; retry the real connect.
async function connectWhenReady(options: SshConnectOptions, attemptsLeft: number): Promise<SshSession> {
  try {
    return await connect(options)
  } catch (connectionError) {
    if (attemptsLeft <= 0) throw connectionError
    await delay(POLL_INTERVAL_MS)

    return connectWhenReady(options, attemptsLeft - 1)
  }
}

function sshPasswordFor(account: EscalationAccount, mode: LoginMode): string {
  if (mode === 'password' || account.sudoAsksPassword) return passwordByUser[account.user]

  return ''
}

function keyPathFor(mode: LoginMode): string {
  const keys = harness.keys as LoginKeys

  return mode === 'key' ? keys.plainKeyPath : keys.lockedKeyPath
}

function loginOptions(account: EscalationAccount, mode: LoginMode): SshConnectOptions {
  const base = { host: HOST, port: PORT, user: account.user, password: sshPasswordFor(account, mode) }
  const suSecret = account.escalation === 'su' ? { rootPassword: passwordByUser.root } : {}
  if (mode === 'password') return { ...base, ...suSecret, access: { loginKind: 'password', escalation: account.escalation } }
  const keySecret = mode === 'key with passphrase' ? { keyPassphrase: lockedKeyPassphrase } : {}

  return { ...base, ...suSecret, ...keySecret, access: { loginKind: 'key', keyPath: keyPathFor(mode), escalation: account.escalation } }
}

function inputOf(payload: Buffer): Readable {
  return Readable.from([payload])
}

function observer(): SshSession {
  return harness.observer as SshSession
}

async function guardFiles(user: string): Promise<string[]> {
  const listing = await observer().exec(`find /tmp -mindepth 1 -maxdepth 1 -user ${shellQuote(user)}`)

  return listing.split('\n').filter((line) => line !== '')
}

async function pathExists(path: string): Promise<boolean> {
  const answer = await observer().exec(`if [ -e ${shellQuote(path)} ]; then echo present; else echo absent; fi`)

  return answer.trim() === 'present'
}

function acceptedLogins(method: 'password' | 'publickey', user: string): number {
  const acceptedLine = `Accepted ${method} for ${user} from `

  return hostLog(harness.container).split('\n').filter((line) => line.includes(acceptedLine)).length
}

async function settle(pending: Promise<unknown>): Promise<Settled> {
  try {
    await pending

    return { succeeded: true, failure: null }
  } catch (failure) {
    return { succeeded: false, failure }
  }
}

async function observeFailure(pending: Promise<unknown>): Promise<Settled> {
  const result = await settle(pending)
  if (!result.succeeded) harness.observedErrors.push(result.failure)

  return result
}

function failureMessage(settled: Settled): string {
  return settled.failure instanceof Error ? settled.failure.message : String(settled.failure)
}

async function runOnce(options: SshConnectOptions, command: string, payload: Buffer): Promise<string> {
  const session = await connect(options)
  try {
    return await session.execWithInput(command, inputOf(payload))
  } finally {
    session.close()
  }
}

function errorText(failure: unknown): string {
  if (!(failure instanceof Error)) return String(failure)
  const causeText = failure.cause === undefined ? '' : errorText(failure.cause)

  return `${failure.message}\n${failure.stack ?? ''}\n${causeText}`
}

function consoleLines(): string[] {
  return harness.consoleSpies.flatMap((spy) => spy.mock.calls.map((callArguments) => callArguments.map((argument) => format(argument)).join(' ')))
}

function occurrences(texts: string[], secret: string): number {
  return texts.filter((text) => text.includes(secret)).length
}

describe.skipIf(process.env.B3D_DEVICE_TARGET === 'real-u1')('login x escalation on a printer that does not log in as root', () => {
  beforeAll(async () => {
    harness.consoleSpies = CONSOLE_METHODS.map((method) => vi.spyOn(console, method))
    harness.keys = makeLoginKeys(lockedKeyPassphrase)
    harness.container = startEscalationHost(PORT)
    setLoginPasswords(harness.container, passwordByUser)
    authorizeKeys(harness.container, harness.keys.publicKeys)
    harness.observer = await connectWhenReady({ host: HOST, port: PORT, user: 'root', password: passwordByUser.root }, SSH_READY_ATTEMPTS)
  })

  afterAll(() => {
    harness.observer?.close()
    if (harness.container) stopContainer(harness.container)
    if (harness.keys) removeLoginKeys(harness.keys)
    harness.consoleSpies.forEach((spy) => spy.mockRestore())
  })

  describe.each(CELLS)('$mode login as $account.user', ({ mode, account }) => {
    const cell = { session: null as SshSession | null, passwordLogins: 0, keyLogins: 0 }

    beforeAll(async () => {
      cell.passwordLogins = acceptedLogins('password', account.user)
      cell.keyLogins = acceptedLogins('publickey', account.user)
      cell.session = await connect(loginOptions(account, mode))
    })

    afterAll(() => cell.session?.close())

    it('logs in the way it was asked to', async () => {
      const usedKey = mode !== 'password'
      const askedMethod = usedKey ? 'publickey' : 'password'
      const otherMethod = usedKey ? 'password' : 'publickey'
      const askedBefore = usedKey ? cell.keyLogins : cell.passwordLogins
      const otherBefore = usedKey ? cell.passwordLogins : cell.keyLogins
      expect(await waitUntil(() => acceptedLogins(askedMethod, account.user) > askedBefore, POLL_ATTEMPTS)).toBe(true)
      expect(acceptedLogins(otherMethod, account.user)).toBe(otherBefore)
    })

    it('runs commands as root', async () => {
      const session = cell.session as SshSession
      expect((await session.exec('id -u')).trim()).toBe('0')
    })

    it('feeds control characters and multibyte text through stdin unchanged', async () => {
      const session = cell.session as SshSession
      expect(await session.execWithInput('cat', inputOf(Buffer.from(TEXT_SAMPLE)))).toBe(TEXT_SAMPLE)
    })

    it('feeds a large input through stdin unchanged', async () => {
      const session = cell.session as SshSession
      expect(await session.execWithInput('cat', inputOf(Buffer.from(LARGE_TEXT)))).toBe(LARGE_TEXT)
    })

    it('feeds every byte value through stdin unchanged', async () => {
      const session = cell.session as SshSession
      const payload = Buffer.concat([ALL_BYTE_VALUES, randomBytes(NOISE_BYTES)])
      const digestLine = await session.execWithInput('sha256sum', inputOf(payload))
      expect(digestLine.split(' ')[0]).toBe(createHash('sha256').update(payload).digest('hex'))
    })

    it.skipIf(account.escalation === 'none')('stages stdin in a temp file that is gone once the command ends', async () => {
      const session = cell.session as SshSession
      const stagedPath = (await session.execWithInput('readlink /proc/self/fd/0', inputOf(Buffer.from('staged')))).trim()
      expect(stagedPath.startsWith('/tmp/')).toBe(true)
      expect(await pathExists(stagedPath)).toBe(false)
      expect(await guardFiles(account.user)).toEqual([])
    })
  })

  describe.each(ESCALATED_ACCOUNTS)('the staged stdin of $user', (account) => {
    it('is gone after a failing command', async () => {
      const result = await observeFailure(runOnce(loginOptions(account, 'password'), 'cat >/dev/null; exit 3', Buffer.from('doomed')))
      expect(result.succeeded).toBe(false)
      expect(await guardFiles(account.user)).toEqual([])
    })

    it('is gone after the connection drops mid-command', async () => {
      const marker = `/run/b3d-drop-${account.user}`
      const link = await openDroppableLink(HOST, PORT)
      const session = await connect({ ...loginOptions(account, 'password'), port: link.port })
      try {
        const outcome = observeFailure(session.execWithInput(`touch ${shellQuote(marker)}; sleep ${HELD_COMMAND_SECONDS}`, inputOf(Buffer.from('held'))))
        expect(await waitUntil(() => pathExists(marker), POLL_ATTEMPTS)).toBe(true)
        expect(await guardFiles(account.user)).toHaveLength(1)
        link.drop()
        expect((await outcome).succeeded).toBe(false)
        expect(await waitUntil(async () => (await guardFiles(account.user)).length === 0, POLL_ATTEMPTS)).toBe(true)
      } finally {
        session.close()
        await link.close()
      }
    })
  })

  describe('a wrong secret', () => {
    it('fails the login on a wrong root password', async () => {
      const options = { host: HOST, port: PORT, user: 'root', password: wrongPassword }
      const refused = await observeFailure(runOnce(options, 'cat', Buffer.from('refused')))
      expect(refused.succeeded).toBe(false)
      expect(refused.failure).toMatchObject({ level: 'client-authentication' })
    })

    it('fails the key login on a wrong passphrase', async () => {
      const options = { ...loginOptions(ROOT_ACCOUNT, 'key with passphrase'), keyPassphrase: wrongPassphrase }
      const refused = await observeFailure(runOnce(options, 'cat', Buffer.from('refused')))
      expect(refused.succeeded).toBe(false)
      expect(failureMessage(refused)).toMatch(/^Cannot parse privateKey/)
    })

    it('fails sudo on a wrong sudo password and leaves no staged stdin', async () => {
      const options = { ...loginOptions(SUDO_ACCOUNT, 'key'), password: wrongPassword }
      const refused = await observeFailure(runOnce(options, 'cat', Buffer.from('refused')))
      expect(refused.succeeded).toBe(false)
      expect(failureMessage(refused)).not.toContain(wrongPassword)
      expect(await guardFiles(SUDO_ACCOUNT.user)).toEqual([])
    })

    it('fails su on a wrong root password and leaves no staged stdin', async () => {
      const options = { ...loginOptions(SU_ACCOUNT, 'password'), rootPassword: wrongPassword }
      const refused = await observeFailure(runOnce(options, 'cat', Buffer.from('refused')))
      expect(refused.succeeded).toBe(false)
      expect(failureMessage(refused)).toMatch(/^su - did not finish the command/)
      expect(await guardFiles(SU_ACCOUNT.user)).toEqual([])
    })
  })

  describe('the U1 call shape', () => {
    it('still logs in as root with a password and runs commands', async () => {
      const session = await connectLikeAnAdapter({ host: HOST, port: PORT, user: 'root', password: passwordByUser.root })
      try {
        expect((await session.exec('id -u')).trim()).toBe('0')
        expect(await session.execWithInput('cat', inputOf(Buffer.from(TEXT_SAMPLE)))).toBe(TEXT_SAMPLE)
      } finally {
        session.close()
      }
    })
  })

  // Last on purpose: these read what every test above left behind.
  describe('no secret leaks', () => {
    it('keeps every secret out of every console line', () => {
      const lines = consoleLines()
      SECRETS.forEach(({ label, value }) => expect(occurrences(lines, value), `${label} in the console`).toBe(0))
    })

    it('keeps every secret out of every error', () => {
      const texts = harness.observedErrors.map(errorText)
      expect(texts.length).toBeGreaterThan(0)
      SECRETS.forEach(({ label, value }) => expect(occurrences(texts, value), `${label} in an error`).toBe(0))
    })

    it('keeps every secret out of every file on the printer', () => {
      SECRETS.forEach(({ label, value }) => {
        expect(hostFilesHolding(harness.container, value), `${label} on the printer`).toEqual({ matchingFiles: '', grepStatus: 1 })
      })
    })

    it('keeps every secret out of the printer log', () => {
      const log = [hostLog(harness.container)]
      SECRETS.forEach(({ label, value }) => expect(occurrences(log, value), `${label} in the sshd log`).toBe(0))
    })
  })
})
