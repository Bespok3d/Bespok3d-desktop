// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// What the OS says about the adapter renderer process, read while it still runs. On Linux the
// kernel's own process status shows the seccomp filter and the separate namespaces of a sandbox.
import { readFileSync, readlinkSync } from 'fs'

import { webContents, type WebContents } from 'electron'

import { isAdapterUrl } from '../scheme'

export interface RendererEvidence {
  pid: number
  statusLines: string[]
  pidNamespace: string
  appPidNamespace: string
}

const SANDBOX_STATUS_FIELDS = ['Seccomp:', 'Seccomp_filters:', 'NoNewPrivs:']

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

// Only Linux has /proc; elsewhere the pid alone is recorded.
export function rendererEvidence(contents: WebContents): RendererEvidence {
  const pid = contents.getOSProcessId()
  if (process.platform !== 'linux') return { pid, statusLines: [], pidNamespace: '', appPidNamespace: '' }

  return {
    pid,
    statusLines: sandboxStatusLines(pid),
    pidNamespace: readOr(() => readlinkSync(`/proc/${pid}/ns/pid`), 'namespace unreadable'),
    appPidNamespace: readOr(() => readlinkSync('/proc/self/ns/pid'), 'namespace unreadable'),
  }
}
