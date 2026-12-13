// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import { useI18n } from '../../../../i18n/context'
import type { TFunction } from '../../../../i18n'
import type { Plugin, PluginConfigField } from '../../../../data/types'
import { resolveMissingDeps } from '../../../../data/deps'
import { updateVariant } from '../../../../data/channels/updates'
import { seedFieldScopes } from '../../../../data/plugin-vars'
import { pluginInstallVars, pluginSavedVars } from '../../update-all'
import { memberBlockReason } from '../../batch-gate'
import { missingRequiredFields } from '../../config/config-form'
import { useStoreOpsContext } from '../../ops/context'
import type { InstallCall } from '../../ops/queue'
import { cardInstalledOnPrinter, cardVariant, type CardInstallContext, type StoreCardContext } from './card-context'

export interface CardInstall {
  phase: 'idle' | 'working' | 'error'
  stepLabel: string
  uploadPercent?: number
  awaitingSettings: boolean
  justInstalled: boolean
  queued: boolean
  depTitles: string[]
  requiredFields: PluginConfigField[]
  errorMessage: string
  errorKind: 'install' | 'uninstall'
  install: () => void
  update: () => void
  submitSettings: (values: Record<string, string>) => void
  cancelSettings: () => void
  retry: () => void
}

function depTitlesOf(plugin: Plugin, ctx: CardInstallContext, installedIds: string[]): string[] {
  const missing = resolveMissingDeps(ctx.catalogPlugins, plugin.id, installedIds)

  return missing.map((depId) => ctx.catalogPlugins.find((candidate) => candidate.id === depId)?.title ?? depId)
}

function installCall(plugin: Plugin, ctx: StoreCardContext, install: CardInstallContext, mode: 'install' | 'update'): InstallCall {
  const installedOnPrinter = cardInstalledOnPrinter(ctx)
  const variant = mode === 'update' ? updateVariant(plugin, installedOnPrinter) : cardVariant(plugin, ctx, installedOnPrinter)
  const vars = mode === 'update' ? pluginSavedVars(plugin, install.savedVars) : pluginInstallVars(plugin, install.savedVars)

  return {
    printerId: install.printerId,
    pluginId: plugin.id,
    vars,
    depIds: resolveMissingDeps(install.catalogPlugins, plugin.id, ctx.installedIds),
    sourceUrl: variant?.registryUrl,
    channel: variant?.channel,
  }
}

// A card installs by itself only when nothing but the print or a missing setting stands in the way.
// Any other refusal is explained by the panel, so the card opens it instead of guessing at a reason.
function blockedBeyondPrint(t: TFunction, plugin: Plugin, install: CardInstallContext, installedIds: string[]): boolean {
  return memberBlockReason(t, plugin, {
    printerId: install.printerId, printActive: false, blockedActions: install.blockedActions,
    catalogPlugins: install.catalogPlugins, installedIds, savedVars: install.savedVars, daemonVersion: install.daemonVersion,
  }) !== null
}

function afterSettingsSaved(plugin: Plugin, install: CardInstallContext, values: Record<string, string>) {
  const fields = plugin.config ?? []
  install.onSaveVars?.({ values, fields, scopeChoices: seedFieldScopes(fields, install.scopeFor) })
}

export function useCardInstall(plugin: Plugin, ctx: StoreCardContext, onOpen: () => void): CardInstall {
  const { t } = useI18n()
  const storeOps = useStoreOpsContext()
  const [awaitingSettings, setAwaitingSettings] = useState(false)
  const install = ctx.install
  const slot = storeOps?.slotFor(plugin.id)
  const runnable = storeOps !== null && install !== undefined
  function begin(mode: 'install' | 'update') {
    if (!runnable) return onOpen()
    if (blockedBeyondPrint(t, plugin, install, ctx.installedIds)) return onOpen()
    const call = installCall(plugin, ctx, install, mode)
    if (install.printActive) return storeOps.queueInstall(call)
    const pending = missingRequiredFields(plugin.config ?? [], call.vars ?? {})
    if (mode === 'install' && pending.length > 0) return setAwaitingSettings(true)
    storeOps.startInstall(call)
  }
  function submitSettings(values: Record<string, string>) {
    if (!runnable) return
    const call = installCall(plugin, ctx, install, 'install')
    setAwaitingSettings(false)
    storeOps.startInstall({ ...call, vars: { ...call.vars, ...values } }, () => afterSettingsSaved(plugin, install, values))
  }

  return {
    phase: slot?.phase ?? 'idle',
    stepLabel: storeOps?.opsFor(plugin.id).stepLabel ?? '',
    uploadPercent: storeOps?.uploadPercentFor(plugin.id),
    awaitingSettings,
    justInstalled: storeOps?.isJustInstalled(plugin.id) ?? false,
    queued: storeOps?.isQueued(plugin.id) ?? false,
    depTitles: install ? depTitlesOf(plugin, install, ctx.installedIds) : [],
    requiredFields: (plugin.config ?? []).filter((field) => field.required),
    errorMessage: slot?.errorMsg ?? '',
    errorKind: slot?.errorKind ?? 'install',
    install: () => begin('install'),
    update: () => begin('update'),
    submitSettings,
    cancelSettings: () => setAwaitingSettings(false),
    retry: () => storeOps?.opsFor(plugin.id).retry(),
  }
}
