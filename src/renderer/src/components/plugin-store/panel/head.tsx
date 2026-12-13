// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Plugin, ReleaseChannel } from '../../../data/types'
import { useI18n } from '../../../i18n/context'
import { sameVersion } from '@bespok3d/contract'
import { versionLabel } from '../../../utils/version'
import { IconUsers, IconDownload } from '../../../design-system/icons'
import { ChannelPill } from '../../common/badges/ChannelPill'
import { LocalBadge } from '../../common/badges/LocalBadge'
import { TrustPill } from '../../common/badges/TrustPill'
import { StatusPill, type StatusKind } from '../../common/badges/StatusPill'
import { PluginCategoryIcon } from '../PluginCategoryIcon'
import { useAssetInfo } from './tabs/sources'
import { useFreshestVersion } from './freshest-version'
import type { PackageTrust } from '../../../../../main/registry/model'

export function PanelHead({ plugin, declaresRoot, installed, deactivated, hasUpdate, installedVersion, installedChannel, packageTrust }: { plugin: Plugin; declaresRoot?: boolean; installed: boolean; deactivated?: boolean; hasUpdate: boolean; installedVersion?: string; installedChannel?: ReleaseChannel; packageTrust?: PackageTrust | null }) {
  const { t } = useI18n()
  const trustLabel = t(`trust.${plugin.trust}.full`)
  const packageTrustLabel = packageTrust ? t(`store.package_trust_${packageTrust}`) : t('store.package_trust_missing')
  // Installed version is read live from the printer. Browsing shows what the plugin's own repo last
  // released, which is the listed version until that repo answers with something newer.
  const freshestVersion = useFreshestVersion(plugin.name)
  const shownVersion = installed && installedVersion ? installedVersion : freshestVersion ?? plugin.version
  // The packaged upstream version pairs with the shown version only when that version is the one the
  // catalog describes. A drifted install (a plugin version the catalog no longer lists) and a version
  // fresher than the list both show plain, since neither one's packaged upstream is the catalog's.
  const shownSwVersion = sameVersion(shownVersion, plugin.version) ? plugin.swVersion : undefined
  const remoteSource = plugin.sources.find((source) => source.downloadUrl && /^https?:/.test(source.downloadUrl))
  const stat = useAssetInfo(remoteSource?.downloadUrl)

  const channel = installed ? installedChannel ?? plugin.channel : plugin.channel
  const status = headStatus({ deactivated, hasUpdate, installed })

  return (
    <header className="panel-head">
      <PluginCategoryIcon category={plugin.category} size={30} />
      <div className="panel-head-main">
        <div className="panel-head-row">
          <h2 className="panel-title">{plugin.title}</h2>
          {status && <StatusPill status={status} />}
        </div>
        <p className="panel-byline">
          <code>{plugin.name}</code>
          <span>{plugin.author ? t('panel.by_publisher_author', { publisher: plugin.publisher, author: plugin.author }) : t('panel.by_publisher', { publisher: plugin.publisher })}</span>
        </p>
        <div className="panel-head-meta">
          <ChannelPill channel={channel} installed={installed} />
          <span className="mono">{versionLabel(t, shownVersion, shownSwVersion)}</span>
          {plugin.local && <LocalBadge />}
          <span className="meta-sep" aria-hidden="true" />
          <TrustPill trust={plugin.trust} icon full title={trustLabel} />
          {installed && <span className="chip" title={t('store.package_trust_help')}>{packageTrustLabel}</span>}
          <RootChip declaresRoot={declaresRoot} />
          {plugin.signer && <span className="chip"><IconUsers size={12} /> {plugin.signer}</span>}
          {stat.publishedAt && <span className="chip">{t('store.published', { date: stat.publishedAt })}</span>}
          {stat.downloadCount != null && <span className="chip"><IconDownload size={12} /> {t('store.downloads', { count: stat.downloadCount })}</span>}
        </div>
      </div>
    </header>
  )
}

function headStatus({ deactivated, hasUpdate, installed }: { deactivated?: boolean; hasUpdate: boolean; installed: boolean }): StatusKind | null {
  if (deactivated) return 'disabled'
  if (hasUpdate) return 'update'

  return installed ? 'installed' : null
}

// A list built before the builder stamped the flag does not say whether the plugin runs as root, so
// that reads as a maybe: only a version that says it does not run as root shows no chip.
function RootChip({ declaresRoot }: { declaresRoot?: boolean }) {
  const { t } = useI18n()
  if (declaresRoot === false) return null

  if (declaresRoot) return <span className="chip" title={t('store.runs_as_root_help')}>{t('store.runs_as_root')}</span>

  return <span className="chip" title={t('store.root_unknown_help')}>{t('store.root_unknown')}</span>
}
