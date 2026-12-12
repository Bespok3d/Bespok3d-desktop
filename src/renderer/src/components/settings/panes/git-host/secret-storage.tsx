// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Where the sign-in is kept: the system keychain of this Bespok3d version, or one encrypted file that
// every Bespok3d version on this computer reads, so live and Staging side by side share one sign-in.
import { Group } from '../../../common/Group'
import { Toggle } from '../../../common/Toggle'
import { SettingRow } from '../../../common/SettingRow'
import { useAsyncAction } from '../../../common/hooks/useAsyncAction'
import { useAsyncResource } from '../../../common/hooks/useAsyncResource'
import { useI18n } from '../../../../i18n/context'
import './git-host.css'

interface SecretStorageGroupProps {
  connecting: boolean
  onStorageChanged: () => Promise<void>
}

export function SecretStorageGroup({ connecting, onStorageChanged }: SecretStorageGroupProps) {
  const { t } = useI18n()
  const storage = useAsyncResource(() => window.b3d.gitHost.secretStorage(), [])
  const sharesFile = storage.value === 'shared-file'
  const move = useAsyncAction(moveSignIn)
  const locked = connecting || move.busy || storage.loading || storage.error !== null

  async function moveSignIn() {
    try {
      await window.b3d.gitHost.setSecretStorage(sharesFile ? 'keychain' : 'shared-file')
      await onStorageChanged()
    } finally {
      storage.reload()
    }
  }

  const hint = (
    <>
      {t('githost.storage.shared_file_hint')}
      {move.error && <p className="gh-form-error">{t('githost.storage.switch_failed')}</p>}
    </>
  )

  return (
    <Group title={t('githost.storage.sign_in_title')}>
      <SettingRow
        label={t('githost.storage.shared_file')}
        hint={hint}
        controls={<Toggle on={sharesFile} onChange={move.run} disabled={locked} ariaLabel={t('githost.storage.shared_file')} />}
      />
    </Group>
  )
}
