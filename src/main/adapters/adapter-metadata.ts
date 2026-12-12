// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// What an adapter package tells the app about its printer before any of its code runs: the defaults
// the enroll screen shows, the steps its client serves, which of them make up each job, and where on
// the printer the daemon lives. It is the manifest's `adapter` key, signed with the rest of it.
import type { AdapterStepInfo } from '@bespok3d/contract/adapter-sdk'
import { isRecord } from '../is-record'

export interface AdapterDefaults {
  sshUser: string
  sshPort: number
  sshPasswordHint: string
  runtimeUser: string
}

export interface AdapterEnvVar {
  name: string
  value: string
  description: string
}

export interface AdapterLifecycle {
  deactivate: string[]
  reactivate: string[]
  remove: string[]
  reboot: string[]
}

export interface AdapterMetadata {
  vendor: string
  description: string
  icon?: string
  restartSeconds: number
  defaults: AdapterDefaults
  envVars: AdapterEnvVar[]
  jinniPackage: string
  jinniVersion: string
  workspaceRoot: string
  daemonLog: string
  steps: AdapterStepInfo[]
  enrollSteps: string[]
  lifecycle: AdapterLifecycle
}

interface AdapterLists {
  envVars: AdapterEnvVar[]
  steps: AdapterStepInfo[]
  enrollSteps: string[]
}

const TEXT_KEYS = ['vendor', 'description', 'jinni_package', 'jinni_version', 'workspace_root', 'daemon_log']

export function adapterMetadataOf(raw: unknown): AdapterMetadata | null {
  if (!isRecord(raw) || !hasText(raw, TEXT_KEYS) || typeof raw.restart_seconds !== 'number') return null
  const defaults = defaultsOf(raw.defaults)
  const lifecycle = lifecycleOf(raw.lifecycle)
  const lists = listsOf(raw)
  if (!defaults || !lifecycle || !lists) return null

  return {
    vendor: String(raw.vendor),
    description: String(raw.description),
    icon: typeof raw.icon === 'string' ? raw.icon : undefined,
    restartSeconds: raw.restart_seconds,
    defaults,
    jinniPackage: String(raw.jinni_package),
    jinniVersion: String(raw.jinni_version),
    workspaceRoot: String(raw.workspace_root),
    daemonLog: String(raw.daemon_log),
    lifecycle,
    ...lists,
  }
}

// A job names its steps by id; an id the client does not serve would only fail halfway through a job
// on a printer, so the package is refused before that.
export function unservedStepId(metadata: AdapterMetadata): string | undefined {
  const servedIds = new Set(metadata.steps.map((step) => step.id))
  const lifecycleIds = Object.values(metadata.lifecycle).flat()

  return [...metadata.enrollSteps, ...lifecycleIds].find((stepId) => !servedIds.has(stepId))
}

function hasText(raw: Record<string, unknown>, keys: string[]): boolean {
  return keys.every((key) => typeof raw[key] === 'string')
}

function listsOf(raw: Record<string, unknown>): AdapterLists | null {
  const envVars = listOf(raw.env_vars, envVarOf)
  const steps = listOf(raw.steps, stepInfoOf)
  const enrollSteps = textListOf(raw.enroll_steps)
  if (!envVars || !steps || !enrollSteps) return null

  return { envVars, steps, enrollSteps }
}

function defaultsOf(raw: unknown): AdapterDefaults | null {
  if (!isRecord(raw) || !hasText(raw, ['ssh_user', 'ssh_password_hint', 'runtime_user']) || typeof raw.ssh_port !== 'number') return null

  return { sshUser: String(raw.ssh_user), sshPort: raw.ssh_port, sshPasswordHint: String(raw.ssh_password_hint), runtimeUser: String(raw.runtime_user) }
}

function envVarOf(raw: unknown): AdapterEnvVar | null {
  if (!isRecord(raw) || !hasText(raw, ['name', 'value', 'description'])) return null

  return { name: String(raw.name), value: String(raw.value), description: String(raw.description) }
}

function stepInfoOf(raw: unknown): AdapterStepInfo | null {
  if (!isRecord(raw) || !hasText(raw, ['id', 'label', 'detail'])) return null

  return { id: String(raw.id), label: String(raw.label), detail: String(raw.detail) }
}

function lifecycleOf(raw: unknown): AdapterLifecycle | null {
  if (!isRecord(raw)) return null
  const deactivate = textListOf(raw.deactivate)
  const reactivate = textListOf(raw.reactivate)
  const remove = textListOf(raw.remove)
  const reboot = textListOf(raw.reboot)
  if (!deactivate || !reactivate || !remove || !reboot) return null

  return { deactivate, reactivate, remove, reboot }
}

function textListOf(raw: unknown): string[] | null {
  return listOf(raw, (entry) => (typeof entry === 'string' ? entry : null))
}

function listOf<Item>(raw: unknown, itemOf: (entry: unknown) => Item | null): Item[] | null {
  if (!Array.isArray(raw)) return null
  const items = raw.map(itemOf)

  return items.every(isPresent) ? items : null
}

function isPresent<Item>(item: Item | null): item is Item {
  return item !== null
}
