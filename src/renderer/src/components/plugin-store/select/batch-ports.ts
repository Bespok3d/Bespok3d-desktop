// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The web ports a batch capture screen must refuse: one another web UI already holds, installed or
// on the same screen. A single install claims such a port and moves the other UI; a batch has no
// claim step, so the screen says why the port cannot be used instead of installing on another one.
import type { Plugin, PluginConfigField } from '../../../data/types'
import type { TFunction } from '../../../i18n'
import { httpPortError, httpPortField, httpPortValue, uiPorts } from '../../../data/ports'
import type { BatchMemberContext } from '../batch-gate'
import type { CapturedPluginValues } from './batch-install'

export interface PortHolder {
  pluginId: string
  port: number
  title: string
}

// The web port each installed UI holds, with the name the user knows that UI by.
export function installedUiPortHolders(context: BatchMemberContext): PortHolder[] {
  const ports = uiPorts(context.catalogPlugins, context.installedIds, context.savedVars)

  return Object.entries(ports).map(([pluginId, port]) => ({ pluginId, port, title: pluginTitle(context.catalogPlugins, pluginId) }))
}

function pluginTitle(plugins: Plugin[], pluginId: string): string {
  return plugins.find((plugin) => plugin.id === pluginId)?.title ?? pluginId
}

// The batch capture screen as the port check sees it: every member on it, what each currently shows,
// and the ports installed UIs hold.
export interface BatchPortScreen {
  members: Plugin[]
  values: CapturedPluginValues
  installedHolders: PortHolder[]
}

// Why one member's web port cannot be used, in the user's words, or null when it can: out of range or
// kept for the printer first, then held by an installed UI or by another member on the screen.
export function batchPortError(t: TFunction, member: Plugin, fields: PluginConfigField[], screen: BatchPortScreen): string | null {
  const ownValues = screen.values[member.id] ?? {}
  const rangeProblem = httpPortError(fields, ownValues)
  if (rangeProblem) return t(rangeProblem.key, rangeProblem.params)
  const port = httpPortValue(fields, ownValues)
  if (port === null) return null
  const holders = [...screen.installedHolders, ...screen.members.flatMap((other) => shownPort(other, screen.values))]
  // An installed plugin being updated holds its own port: that port is never taken from it.
  const holder = holders.find((candidate) => candidate.port === port && candidate.pluginId !== member.id)

  return holder ? t('store.port_taken', { port, other: holder.title }) : null
}

// The port another member shows on the screen, when it shows one.
function shownPort(member: Plugin, values: CapturedPluginValues): PortHolder[] {
  const portField = httpPortField(member)
  const shown = portField ? values[member.id]?.[portField.key] : undefined

  return shown ? [{ pluginId: member.id, port: Number(shown), title: member.title }] : []
}
