// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import type { Plugin, Printer } from '../../../../data/types'
import { useI18n } from '../../../../i18n/context'
import type { UsePluginOpsResult } from '../../../../hooks/pluginOps'
import { IconInfo } from '../../../../design-system/icons'
import { ConfirmActionDialog } from '../../../common/overlay/ConfirmActionDialog'
import { InstallErrorModal } from './InstallErrorModal'
import { LocalRemoveDialog, type LocalRemoveContext } from './LocalRemoveDialog'
import { LocalRemoveIncomplete } from './LocalRemoveIncomplete'
import { UninstallConfirm } from './UninstallConfirm'
import { usePanelActions } from '../actions'
import { mainProcessMessage } from '../../../../utils/errorMessage'

export interface LocalRemoveHandlers {
  // Refreshes what the removal changed: the catalog, and the selected printer when it is in removedFrom.
  onSettled: (removedFrom: LocalRemoveResult['removedFrom']) => void
  // Closes the panel: the plugin may no longer exist once its sideloaded source is gone.
  onDone: () => void
}

function isComplete(result: LocalRemoveResult): boolean {
  return result.failedOn.length === 0 && result.packageError === null
}

// Drives the explained removal of a sideloaded package. Main answers printer by printer, so a printer
// that refused is named and the printers that changed are refreshed, never reported as untouched.
// Retry opens the removal dialog again rather than repeating the call, so after a failure the user
// picks from the printers the plugin is still on.
export function useLocalRemove(pluginId: string, { onSettled, onDone }: LocalRemoveHandlers) {
  const [context, setContext] = useState<LocalRemoveContext | null>(null)
  const [removing, setRemoving] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [incomplete, setIncomplete] = useState<LocalRemoveResult | null>(null)
  function showFailure(error: unknown) {
    setContext(null)
    setRemoving(false)
    setFailure(mainProcessMessage(error))
  }
  function settle(result: LocalRemoveResult) {
    setContext(null)
    setRemoving(false)
    onSettled(result.removedFrom)
    if (isComplete(result)) onDone()
    else setIncomplete(result)
  }
  function request() {
    setFailure(null)
    setIncomplete(null)
    window.b3d.localStore.removeContext(pluginId).then(setContext, showFailure)
  }
  function confirm(uninstallFrom: string[]) {
    setRemoving(true)
    window.b3d.localStore.remove(pluginId, uninstallFrom).then(settle, showFailure)
  }

  return {
    context, removing, failure, incomplete, request, confirm,
    cancel: () => setContext(null), dismissFailure: () => setFailure(null), dismissIncomplete: () => setIncomplete(null),
  }
}

// The printer declares a daemon floor this plugin needs, and would not say which daemon it is running.
// That is a question the app could not ask, not a bad pair, so it warns and lets the user decide. A pair
// the app CAN judge never reaches here: the Install button is dark and says both versions instead.
function DaemonVersionUnknownGate({ plugin, onConfirm, onCancel }: {
  plugin: Plugin; onConfirm: () => void; onCancel: () => void
}) {
  const { t } = useI18n()

  return (
    <ConfirmActionDialog
      title={t('store.daemon_unknown.title')}
      summary={t('store.daemon_unknown.summary', {
        plugin: plugin.title,
        required: plugin.minDaemonVersion ?? '',
      })}
      detail={t('store.daemon_unknown.detail', { required: plugin.minDaemonVersion ?? '' })}
      confirmLabel={t('store.daemon_unknown.confirm')}
      tone="warn"
      icon={IconInfo}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  )
}

// The modal/dialog layer that sits over the panel: a hard install error, the daemon-too-old gate, the
// uninstall confirm, and the sideloaded-package removal dialog with its outcome.
export function PanelGates({ plugin, printer, ops, dependents, actions, localRemove, onClose }: {
  plugin: Plugin; printer?: Printer | null; ops: UsePluginOpsResult; dependents: string[]
  actions: ReturnType<typeof usePanelActions>; localRemove: ReturnType<typeof useLocalRemove>
  onClose: () => void
}) {
  return (
    <>
      {ops.phase === 'error' && (
        <InstallErrorModal plugin={plugin} printer={printer} kind={ops.errorKind} errorMsg={ops.errorMsg} onRetry={ops.retry} onClose={onClose} />
      )}
      {actions.showDaemonGate && (
        <DaemonVersionUnknownGate plugin={plugin} onConfirm={actions.confirmDaemonGate} onCancel={() => actions.setShowDaemonGate(false)} />
      )}
      {actions.showUninstallGate && (
        <UninstallConfirm
          pluginTitle={plugin.title} dependents={dependents} onBackupData={actions.backupData}
          onUninstall={actions.confirmUninstall} onCancel={() => actions.setShowUninstallGate(false)}
        />
      )}
      {localRemove.context && (
        <LocalRemoveDialog
          pluginTitle={plugin.title} context={localRemove.context} removing={localRemove.removing}
          onRemove={localRemove.confirm} onCancel={localRemove.cancel}
        />
      )}
      {localRemove.incomplete && (
        <LocalRemoveIncomplete pluginTitle={plugin.title} result={localRemove.incomplete} onRetry={localRemove.request} onClose={localRemove.dismissIncomplete} />
      )}
      {localRemove.failure && (
        <InstallErrorModal plugin={plugin} printer={printer} kind="uninstall" errorMsg={localRemove.failure} onRetry={localRemove.request} onClose={localRemove.dismissFailure} />
      )}
    </>
  )
}
