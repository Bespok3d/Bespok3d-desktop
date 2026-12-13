// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PluginSource } from '../../../../data/types'
import { useI18n } from '../../../../i18n/context'
import { IconDownload } from '../../../../design-system/icons'
import { ChannelMark } from '../../../common/badges/ChannelMark'
import { versionLabel } from '../../../../utils/version'
import { useAssetInfo } from '../tabs/sources'
import { displayVersion } from './rows'

// The version Install takes when the user picks nothing, with its channel, the date it was released
// and its download count when the release host reports them.
export function InstallPick({ pick }: { pick: PluginSource }) {
  const { t } = useI18n()
  const stat = useAssetInfo(pick.downloadUrl)

  return (
    <div className="install-pick">
      <ChannelMark channel={pick.channel} />
      <div className="install-pick-text">
        <span className="install-pick-title">{t('panel.pick.title', { version: versionLabel(t, displayVersion(pick.version), pick.swVersion) })}</span>
        <span className="ink-3 small">{t('panel.pick.hint')}</span>
        {(stat.publishedAt || stat.downloadCount != null) && (
          <span className="panel-head-meta">
            {stat.publishedAt && <span className="chip">{t('store.published', { date: stat.publishedAt })}</span>}
            {stat.downloadCount != null && <span className="chip"><IconDownload size={12} /> {t('store.downloads', { count: stat.downloadCount })}</span>}
          </span>
        )}
      </div>
    </div>
  )
}
