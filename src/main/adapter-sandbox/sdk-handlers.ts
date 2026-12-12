// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// What each SDK call does in the app. Arguments come from untrusted client code, so each handler
// checks them before touching the printer. Bytes going back are always fresh copies: a Node Buffer
// can be a view on a shared pool, and sending the view would leak the rest of the pool.
import { Readable } from 'stream'

import type { AdapterLogLevel, SdkMethod } from '@bespok3d/contract/adapter-sdk'

import type { SshSession } from '../ssh'

export interface PackageFileSource {
  read: (packagePath: string) => Promise<Uint8Array>
  list: (packageDirectory: string) => Promise<string[]>
}

export interface DaemonPackageSource {
  read: (packagePath: string) => Promise<Uint8Array>
}

export interface SdkHost {
  currentSession: () => SshSession
  waitBack: () => Promise<{ ip: string }>
  packageFiles: PackageFileSource
  daemonPackage: DaemonPackageSource
  onProgress: (hint: string, stepFraction?: number) => void
  onLog: (level: AdapterLogLevel, text: string) => void
}

type SdkHandler = (host: SdkHost, args: readonly unknown[]) => Promise<unknown>

const LOG_LEVELS: ReadonlySet<unknown> = new Set<AdapterLogLevel>(['info', 'warn', 'error'])
// Text a client sends for the user to read is cut to this length, so it cannot flood the app.
export const CLIENT_TEXT_LIMIT = 2_000
// A package path stays inside its package: no root, no Windows separator, no NUL, no way up.
const PACKAGE_PATH_ESCAPES = /^\/|\\|\0|(^|\/)\.\.(\/|$)/

function badArguments(method: SdkMethod): Error {
  return new Error(`Bad arguments for ${method}`)
}

function textArgument(args: readonly unknown[], index: number, method: SdkMethod): string {
  const value = args[index]
  if (typeof value !== 'string') throw badArguments(method)

  return value
}

function bytesArgument(args: readonly unknown[], index: number, method: SdkMethod): Uint8Array {
  const value = args[index]
  if (!(value instanceof Uint8Array)) throw badArguments(method)

  return value
}

function packagePathArgument(args: readonly unknown[], method: SdkMethod): string {
  const packagePath = textArgument(args, 0, method)
  if (PACKAGE_PATH_ESCAPES.test(packagePath)) throw badArguments(method)

  return packagePath
}

function isStepFraction(value: unknown): value is number | undefined {
  return value === undefined || (typeof value === 'number' && value >= 0 && value <= 1)
}

async function exec(host: SdkHost, args: readonly unknown[]): Promise<string> {
  return host.currentSession().exec(textArgument(args, 0, 'printer.exec'))
}

async function execWithInput(host: SdkHost, args: readonly unknown[]): Promise<string> {
  const command = textArgument(args, 0, 'printer.execWithInput')
  const input = Buffer.from(bytesArgument(args, 1, 'printer.execWithInput'))

  return host.currentSession().execWithInput(command, Readable.from([input]))
}

async function read(host: SdkHost, args: readonly unknown[]): Promise<string> {
  return host.currentSession().getContent(textArgument(args, 0, 'printer.read'))
}

async function write(host: SdkHost, args: readonly unknown[]): Promise<void> {
  const remotePath = textArgument(args, 0, 'printer.write')
  const content = args[1]
  if (typeof content === 'string') return host.currentSession().putContent(remotePath, content)

  return host.currentSession().putBytes(remotePath, Buffer.from(bytesArgument(args, 1, 'printer.write')))
}

async function waitBack(host: SdkHost): Promise<{ ip: string }> {
  return host.waitBack()
}

async function packageRead(host: SdkHost, args: readonly unknown[]): Promise<Uint8Array> {
  return new Uint8Array(await host.packageFiles.read(packagePathArgument(args, 'package.read')))
}

async function packageList(host: SdkHost, args: readonly unknown[]): Promise<string[]> {
  return [...(await host.packageFiles.list(packagePathArgument(args, 'package.list')))]
}

async function daemonPackageRead(host: SdkHost, args: readonly unknown[]): Promise<Uint8Array> {
  return new Uint8Array(await host.daemonPackage.read(packagePathArgument(args, 'daemonPackage.read')))
}

async function progress(host: SdkHost, args: readonly unknown[]): Promise<void> {
  const hint = textArgument(args, 0, 'progress')
  const stepFraction = args[1]
  if (!isStepFraction(stepFraction)) throw badArguments('progress')
  host.onProgress(hint.slice(0, CLIENT_TEXT_LIMIT), stepFraction)
}

async function log(host: SdkHost, args: readonly unknown[]): Promise<void> {
  const level = args[0]
  if (!LOG_LEVELS.has(level)) throw badArguments('log')
  host.onLog(level as AdapterLogLevel, textArgument(args, 1, 'log').slice(0, CLIENT_TEXT_LIMIT))
}

const SDK_HANDLERS: Readonly<Record<SdkMethod, SdkHandler>> = {
  'printer.exec': exec,
  'printer.execWithInput': execWithInput,
  'printer.read': read,
  'printer.write': write,
  'printer.waitBack': waitBack,
  'package.read': packageRead,
  'package.list': packageList,
  'daemonPackage.read': daemonPackageRead,
  progress,
  log,
}

export function handleSdkCall(host: SdkHost, method: SdkMethod, args: readonly unknown[]): Promise<unknown> {
  return SDK_HANDLERS[method](host, args)
}
