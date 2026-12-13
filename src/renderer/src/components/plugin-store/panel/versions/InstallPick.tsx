// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PluginSource } from '../../../../data/types'
import { useI18n } from '../../../../i18n/context'
import { ChannelMark } from '../../../common/badges/ChannelMark'
import { versionLabel } from '../../../../utils/version'
import { displayVersion } from './rows'

// The version Install takes when the user picks nothing, with its channel.
export function InstallPick({ pick }: { pick: PluginSource }) {
  const { t } = useI18n()

  return (
    <div className="install-pick">
      <ChannelMark channel={pick.channel} />
      <div className="install-pick-text">
        <span className="install-pick-title">{t('panel.pick.title', { version: versionLabel(t, displayVersion(pick.version), pick.swVersion) })}</span>
        <span className="install-pick-hint">{t('panel.pick.hint')}</span>
      </div>
    </div>
  )
}
