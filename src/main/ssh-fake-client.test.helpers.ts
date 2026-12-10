// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A scripted ssh2 client for the SSH core tests: no network. Each command gets a FakeChannel that
// records what was written to its stdin, and the test's FakePrinter decides what the command prints.
import { EventEmitter } from 'events'
import { Writable } from 'stream'

import type { Client, ClientChannel, ExecOptions } from 'ssh2'

export interface ExecCall {
  command: string
  options: ExecOptions
  channel: FakeChannel
}

export type FakePrinter = (call: ExecCall) => void

type ExecCallback = (execError: Error | undefined, channel: ClientChannel) => void

export class FakeChannel extends Writable {
  readonly stdin: Buffer[] = []
  stdinEnded = false
  closedByClient = false
  readonly stderr = new EventEmitter()

  constructor() {
    super({ autoDestroy: false, emitClose: false })
  }

  override _write(chunk: Buffer, _encoding: BufferEncoding, callback: () => void): void {
    this.stdin.push(chunk)
    this.emit('stdin', chunk)
    callback()
  }

  override _final(callback: () => void): void {
    this.stdinEnded = true
    this.emit('stdin-end')
    callback()
  }

  stdinText(): string {
    return Buffer.concat(this.stdin).toString()
  }

  // Output is deferred like real network data, so the code under test has attached its listeners.
  print(output: string | Buffer): void {
    setImmediate(() => this.emit('data', Buffer.from(output)))
  }

  printError(output: string): void {
    setImmediate(() => this.stderr.emit('data', Buffer.from(output)))
  }

  // An undefined exit code is how a dropped connection closes a channel.
  exit(exitCode: number | undefined): void {
    setImmediate(() => this.emit('close', exitCode))
  }

  // ssh2's close() ends the channel from this side; the server's reply carries no exit code.
  close(): void {
    this.closedByClient = true
    this.exit(undefined)
  }

  exitAfterStdin(exitCode: number): void {
    this.once('stdin-end', () => this.exit(exitCode))
  }
}

export class FakeSshClient {
  readonly calls: ExecCall[] = []
  ended = false
  private readonly printer: FakePrinter

  constructor(printer: FakePrinter) {
    this.printer = printer
  }

  exec(command: string, options: ExecOptions, callback: ExecCallback): void {
    const call: ExecCall = { command, options, channel: new FakeChannel() }
    this.calls.push(call)
    this.printer(call)
    callback(undefined, call.channel as unknown as ClientChannel)
  }

  end(): void {
    this.ended = true
  }

  asClient(): Client {
    return this as unknown as Client
  }
}
