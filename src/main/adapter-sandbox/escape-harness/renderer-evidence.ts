// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// What Chromium and the OS say about the adapter renderer process, read while it still runs. On Linux
// the kernel's own process status shows the seccomp filter and the separate namespaces of a sandbox.
import { readFileSync, readlinkSync } from 'fs'

import { webContents, type WebContents } from 'electron'

import { isAdapterUrl } from '../scheme'
import { withTimeout } from '../timeouts'

import { PAGE_VISIBILITY_READ_LIMIT_MS } from './run-limits'

export interface RendererEvidence {
  pid: number
  pageVisibility: string
  statusLines: string[]
  pidNamespace: string
  appPidNamespace: string
}

const SANDBOX_STATUS_FIELDS = ['Seccomp:', 'Seccomp_filters:', 'NoNewPrivs:']
// A world of its own: the page's scripts cannot redefine what is read there. 999 is Electron's preload world.
const EVIDENCE_WORLD_ID = 1000

function adapterPages(): WebContents[] {
  return webContents.getAllWebContents().filter((contents) => isAdapterUrl(contents.getURL()))
}

export function adapterContents(): WebContents | undefined {
  return adapterPages()[0]
}

export function adapterPageCount(): number {
  return adapterPages().length
}

function readOr(read: () => string, unreadable: string): string {
  try {
    return read()
  } catch (readError) {
    return `${unreadable}: ${readError instanceof Error ? readError.message : String(readError)}`
  }
}

function sandboxStatusLines(pid: number): string[] {
  const status = readOr(() => readFileSync(`/proc/${pid}/status`, 'utf8'), 'status unreadable')

  return status.split('\n').filter((line) => SANDBOX_STATUS_FIELDS.some((field) => line.startsWith(field)))
}

// A read that fails or hangs is recorded, never turned into the scenario's ending.
async function readPageVisibility(contents: WebContents): Promise<string> {
  const visibilityRead = contents.executeJavaScriptInIsolatedWorld(EVIDENCE_WORLD_ID, [{ code: 'document.visibilityState' }])
  try {
    return String(await withTimeout(visibilityRead, PAGE_VISIBILITY_READ_LIMIT_MS, 'Reading the page visibility'))
  } catch (readError) {
    return `visibility unreadable: ${readError instanceof Error ? readError.message : String(readError)}`
  }
}

type SandboxProcessState = Pick<RendererEvidence, 'statusLines' | 'pidNamespace' | 'appPidNamespace'>

// Only Linux has /proc; elsewhere the sandbox fields stay empty.
function sandboxProcessState(pid: number): SandboxProcessState {
  if (process.platform !== 'linux') return { statusLines: [], pidNamespace: '', appPidNamespace: '' }

  return {
    statusLines: sandboxStatusLines(pid),
    pidNamespace: readOr(() => readlinkSync(`/proc/${pid}/ns/pid`), 'namespace unreadable'),
    appPidNamespace: readOr(() => readlinkSync('/proc/self/ns/pid'), 'namespace unreadable'),
  }
}

// The sandbox state is read first: the visibility read can wait seconds, and the renderer may be gone by then.
export async function rendererEvidence(contents: WebContents): Promise<RendererEvidence> {
  const pid = contents.getOSProcessId()
  const processState = sandboxProcessState(pid)
  const pageVisibility = await readPageVisibility(contents)

  return { pid, pageVisibility, ...processState }
}
