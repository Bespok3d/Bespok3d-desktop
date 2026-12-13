// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useI18n } from '../../../../i18n/context'

interface EraseDataChoiceProps {
  eraseData: boolean
  onEraseData: (eraseData: boolean) => void
  offerBackup: boolean
  backUpFirst: boolean
  onBackUpFirst: (backUpFirst: boolean) => void
  // Why the backup was not saved, as the main process put it; null when nothing failed.
  backupError: string | null
  locked: boolean
}

// The line under the box always says what happens to the data with the box as it stands.
export function EraseDataChoice({ eraseData, onEraseData, offerBackup, backUpFirst, onBackUpFirst, backupError, locked }: EraseDataChoiceProps) {
  const { t } = useI18n()

  return (
    <div className="erase-choice">
      <label className="dialog-suppress">
        <input type="checkbox" checked={eraseData} disabled={locked} onChange={(changeEvent) => onEraseData(changeEvent.target.checked)} />
        {t('store.uninstall.erase')}
      </label>
      <p className="erase-line">{eraseData ? t('store.uninstall.erase_line') : t('store.uninstall.keep_line')}</p>
      {offerBackup && (
        <label className="dialog-suppress">
          <input type="checkbox" checked={backUpFirst} disabled={locked} onChange={(changeEvent) => onBackUpFirst(changeEvent.target.checked)} />
          {t('store.uninstall.backup')}
        </label>
      )}
      {backupError !== null && (
        <p className="erase-line failed" role="alert">{t('store.uninstall.backup_failed')} {backupError}</p>
      )}
    </div>
  )
}
