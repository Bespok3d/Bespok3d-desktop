// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useRef, useState } from 'react'
import type { TFunction } from '../../../../i18n'
import { useI18n } from '../../../../i18n/context'
import { ConfirmActionDialog } from '../../../common/overlay/ConfirmActionDialog'
import { mainProcessMessage } from '../../../../utils/errorMessage'
import { EraseDataChoice } from './EraseDataChoice'
import './uninstall-confirm.css'

interface UninstallConfirmProps {
  pluginTitle: string
  dependents: string[]
  // Saves the plugin's data to a file the user picks. It resolves true once saved, false when the user
  // closed the save dialog, and rejects with the reason when the save failed. Unsaved = nothing removed.
  onBackupData?: () => Promise<boolean>
  onUninstall: (eraseData: boolean) => void
  onCancel: () => void
}

interface UninstallCopy {
  title: string
  summary: string
  detail: string
  confirmLabel: string
}

// With dependents the confirm keeps the cascade wording, so the user still learns what else goes.
function uninstallCopy(t: TFunction, pluginTitle: string, dependents: string[]): UninstallCopy {
  if (dependents.length > 0) {
    return {
      title: t('store.cascade.title'),
      summary: t('store.cascade.summary', { plugin: pluginTitle, deps: dependents.join(', ') }),
      detail: t('store.cascade.detail'),
      confirmLabel: t('store.cascade.confirm'),
    }
  }

  return {
    title: t('store.uninstall.title', { plugin: pluginTitle }),
    summary: t('store.uninstall.summary', { plugin: pluginTitle }),
    detail: t('store.uninstall.detail'),
    confirmLabel: t('btn.uninstall'),
  }
}

// Every uninstall from the detail window passes here. Keeping the data is the default, because a
// reinstall then finds the setup where the user left it.
export function UninstallConfirm({ pluginTitle, dependents, onBackupData, onUninstall, onCancel }: UninstallConfirmProps) {
  const { t } = useI18n()
  const [eraseData, setEraseData] = useState(false)
  const [backUpFirst, setBackUpFirst] = useState(false)
  const [backupError, setBackupError] = useState<string | null>(null)
  // While the backup is written the choices and the confirm are locked, so the uninstall that follows
  // is the one the user confirmed.
  const [saving, setSaving] = useState(false)
  // A backup can still be writing when the user cancels; the uninstall it was waiting for then stays off.
  const cancelled = useRef(false)
  // A backup is only worth offering when there is something about to be erased.
  const backup = eraseData ? onBackupData : undefined

  // A closed save dialog is the user changing their mind, not a failure: the confirm simply stays open.
  function backUpThenUninstall(saveData: () => Promise<boolean>) {
    setSaving(true)
    setBackupError(null)
    saveData()
      .then((saved) => { if (saved && !cancelled.current) onUninstall(true) })
      .catch((error: unknown) => {
        console.error('plugin data backup failed', error)
        setBackupError(mainProcessMessage(error))
      })
      .finally(() => setSaving(false))
  }
  function confirm() {
    if (backup && backUpFirst) {
      backUpThenUninstall(backup)

      return
    }
    onUninstall(eraseData)
  }
  // A failed backup is about the choice it was made for; a new choice clears it.
  function chooseErase(erase: boolean) {
    setBackupError(null)
    setEraseData(erase)
  }
  function chooseBackUpFirst(backUp: boolean) {
    setBackupError(null)
    setBackUpFirst(backUp)
  }
  function cancel() {
    cancelled.current = true
    onCancel()
  }

  return (
    <ConfirmActionDialog
      {...uninstallCopy(t, pluginTitle, dependents)}
      danger
      extra={(
        <EraseDataChoice
          eraseData={eraseData} onEraseData={chooseErase}
          offerBackup={backup !== undefined} backUpFirst={backUpFirst} onBackUpFirst={chooseBackUpFirst}
          backupError={backupError} locked={saving}
        />
      )}
      busy={saving}
      onConfirm={confirm}
      onCancel={cancel}
    />
  )
}
