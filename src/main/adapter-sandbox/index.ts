// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Opens a sandboxed run of one adapter client against one printer. The sandbox takes over the
// given SSH session: it is closed when the job ends, fails, or cannot start.
import { lookup } from 'dns/promises'
import { join } from 'path'

import type { AdapterLogLevel, AdapterStepContext, AdapterStepInfo, AdapterStepPatch, HostMessage } from '@bespok3d/contract/adapter-sdk'
import { app, type MessagePortMain } from 'electron'

import type { SshSession } from '../ssh'

import { AdapterJob, type SandboxConnection } from './job'
import { PrinterLink, type PrinterLinkDeps } from './printer-link'
import { readBoardSerial, readPrinterIdentity } from './printer-identity'
import { createLockedSession } from './session'
import type { DaemonPackageSource, PackageFileSource, SdkHost } from './sdk-handlers'
import { sleep } from './sleep'
import { HANDSHAKE_LIMIT_MS, STEP_LIMIT_MS } from './timeouts'
import { openSandboxWindow, type SandboxWindow } from './window'

export { registerAdapterScheme } from './scheme'
export { keepAdapterRendererForeground } from './renderer-priority'

export interface AdapterSandboxOptions {
  clientSource: string
  session: SshSession
  connectPrinter: (ip: string) => Promise<SshSession>
  packageFiles: PackageFileSource
  daemonPackage: DaemonPackageSource
  onProgress: (hint: string, stepFraction?: number) => void
  onLog: (level: AdapterLogLevel, text: string) => void
  stepLimitMs?: number
  preloadPath?: string
}

export interface AdapterStepResult {
  patch: AdapterStepPatch
  ip: string
}

export interface AdapterSandbox {
  steps: AdapterStepInfo[]
  runStep: (stepId: string, ctx: AdapterStepContext) => Promise<AdapterStepResult>
  // Where the printer answers now: a step that failed after the printer came back elsewhere returns
  // no result to carry the new address, and a retry must not go to the old one.
  printerIp: () => string
  close: () => void
}

const SANDBOX_PRELOAD_PATH = join(__dirname, '../preload/adapter-sandbox.js')

async function lookupAddress(mdnsName: string): Promise<string> {
  return (await lookup(mdnsName)).address
}

function printerLinkDeps(options: AdapterSandboxOptions): PrinterLinkDeps {
  return { connectAt: options.connectPrinter, lookupAddress, readBoardSerial, onProgress: options.onProgress, sleep, now: Date.now }
}

function sdkHost(options: AdapterSandboxOptions, link: PrinterLink): SdkHost {
  return {
    currentSession: () => link.current(),
    waitBack: () => link.waitBack(),
    packageFiles: options.packageFiles,
    daemonPackage: options.daemonPackage,
    onProgress: options.onProgress,
    onLog: options.onLog,
  }
}

function portConnection(port: MessagePortMain): SandboxConnection {
  return {
    onMessage: (listener) => {
      port.on('message', (event) => listener(event.data))
      port.start()
    },
    onClose: (listener) => port.on('close', listener),
    post: (message: HostMessage) => port.postMessage(message),
    close: () => port.close(),
  }
}

// The renderer always reports itself sandboxed; only the app's own switches show the OS sandbox
// was turned off (ELECTRON_DISABLE_SANDBOX ends up as this switch too).
function isOsSandboxOn(): boolean {
  return !app.commandLine.hasSwitch('no-sandbox')
}

function createJob(options: AdapterSandboxOptions, link: PrinterLink, window: SandboxWindow): AdapterJob {
  const job = new AdapterJob({
    connection: portConnection(window.port),
    host: sdkHost(options, link),
    osSandboxOn: isOsSandboxOn(),
    stepLimitMs: options.stepLimitMs ?? STEP_LIMIT_MS,
    handshakeLimitMs: HANDSHAKE_LIMIT_MS,
    teardown: () => {
      window.destroy()
      link.close()
    },
  })
  window.onLost((reason) => job.lose(reason))

  return job
}

async function runStepOnPrinter(job: AdapterJob, link: PrinterLink, stepId: string, ctx: AdapterStepContext): Promise<AdapterStepResult> {
  const patch = await job.runStep(stepId, ctx)

  return { patch, ip: link.current().host }
}

async function startJob(options: AdapterSandboxOptions, link: PrinterLink): Promise<AdapterSandbox> {
  const lockedSession = await createLockedSession(options.clientSource)
  const window = await openSandboxWindow({ lockedSession, preloadPath: options.preloadPath ?? SANDBOX_PRELOAD_PATH })
  const job = createJob(options, link, window)
  const steps = await job.ready

  return {
    steps,
    runStep: (stepId, ctx) => runStepOnPrinter(job, link, stepId, ctx),
    printerIp: () => link.current().host,
    close: () => job.close(),
  }
}

export async function openAdapterSandbox(options: AdapterSandboxOptions): Promise<AdapterSandbox> {
  const identity = await readPrinterIdentity(options.session)
  const link = new PrinterLink(options.session, identity, printerLinkDeps(options))
  try {
    return await startJob(options, link)
  } catch (setupError) {
    link.close()
    throw setupError
  }
}
