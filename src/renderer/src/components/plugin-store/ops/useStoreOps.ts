// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { IDLE_OP_SLOT, opsFromSlot, type OpSlot, type UsePluginOpsResult } from '../../../hooks/pluginOps'
import { useI18n } from '../../../i18n/context'
import { useJustInstalled } from './useJustInstalled'
import { useUploadPercent } from './useUploadPercent'
import { useOpRunner, type OpDone } from './useOpRunner'
import { useInstallQueue } from './useInstallQueue'
import type { AfterInstall, InstallCall } from './queue'

export interface StoreOpsOptions {
  printerId: string | undefined
  printActive: boolean
  onDone: OpDone
}

// One op state per plugin for the whole store, so the card and the panel of a plugin always show the
// same install, and the installs that waited for a print can run one after the other.
export interface StoreOps {
  opsFor: (pluginId: string, afterInstall?: AfterInstall) => UsePluginOpsResult
  slotFor: (pluginId: string) => OpSlot
  uploadPercentFor: (pluginId: string) => number | undefined
  isJustInstalled: (pluginId: string) => boolean
  isQueued: (pluginId: string) => boolean
  startInstall: (call: InstallCall, afterInstall?: AfterInstall) => void
  queueInstall: (call: InstallCall, afterInstall?: AfterInstall) => void
  cancelQueued: (pluginId: string) => void
}

export function useStoreOps({ printerId, printActive, onDone }: StoreOpsOptions): StoreOps {
  const { t } = useI18n()
  const justInstalled = useJustInstalled()
  const uploadPercent = useUploadPercent(printerId)
  const runner = useOpRunner(onDone, justInstalled)
  const queue = useInstallQueue({ printerId, printActive, startQueued: (call, afterInstall, onSettled) => runner.startInstall(call, afterInstall, onSettled) })
  function slotFor(pluginId: string): OpSlot {
    return runner.slots[pluginId] ?? IDLE_OP_SLOT
  }
  function opsFor(pluginId: string, afterInstall?: AfterInstall): UsePluginOpsResult {
    return {
      ...opsFromSlot(t, slotFor(pluginId)),
      install: (installPrinterId, id, vars, depIds, sourceUrl, channel) => runner.startInstall({ printerId: installPrinterId, pluginId: id, vars, depIds, sourceUrl, channel }, afterInstall),
      uninstall: (uninstallPrinterId, id, cascade, eraseData) => runner.run({ call: { op: 'uninstall', printerId: uninstallPrinterId, pluginId: id, cascade, eraseData } }),
      retry: () => runner.retry(pluginId),
    }
  }
  function uploadPercentFor(pluginId: string): number | undefined {
    const uploading = pluginId === runner.lastStartedId && slotFor(pluginId).phase === 'working'

    return uploading && uploadPercent !== null ? uploadPercent : undefined
  }

  return { ...queue, opsFor, slotFor, uploadPercentFor, startInstall: runner.startInstall, isJustInstalled: (pluginId) => justInstalled.ids.has(pluginId) }
}
