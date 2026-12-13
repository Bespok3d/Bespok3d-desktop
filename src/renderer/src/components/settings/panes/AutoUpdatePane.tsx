// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Plugin, Printer, ReleaseChannel } from '../../../data/types'
import { useCatalog } from '../../../data/catalog'
import { useI18n } from '../../../i18n/context'
import { versionLabel } from '../../../utils/version'
import { IconRefresh } from '../../../design-system/icons'
import { Button } from '../../common/Button'
import { Toggle } from '../../common/Toggle'
import { ChannelMark } from '../../common/badges/ChannelMark'
import { useAutoUpdatePlugins } from '../../common/hooks/useAutoUpdatePlugins'
import { useChannelPrefs } from '../../common/hooks/useChannelPrefs'
import { PluginCategoryIcon } from '../../plugin-store/PluginCategoryIcon'

interface AutoUpdatePaneProps {
  selectedPrinter: Printer | null
  onOpenPlugin: (pluginId: string) => void
}

interface AutoUpdateRowProps {
  pluginId: string
  // Missing while the lists load, or when the list that offered the plugin is switched off: the row
  // still shows, so the user can always stop a plugin updating itself.
  plugin: Plugin | undefined
  channel: ReleaseChannel
  installedVersion: string | undefined
  onTurnOff: () => void
  onOpen: () => void
}

function AutoUpdateRow({ pluginId, plugin, channel, installedVersion, onTurnOff, onOpen }: AutoUpdateRowProps) {
  const { t } = useI18n()
  const name = plugin?.title ?? pluginId

  return (
    <li className="settings-row auto-row">
      <PluginCategoryIcon category={plugin?.category ?? ''} size={18} />
      <div className="settings-row-text">
        <span className="settings-row-label">{name}</span>
        <span className="auto-row-meta">
          <ChannelMark channel={channel} size="sm" />
          {installedVersion && <span className="mono small">{versionLabel(t, installedVersion)}</span>}
        </span>
      </div>
      {plugin && <Button variant="link" size="sm" onClick={onOpen}>{t('btn.open')}</Button>}
      <Toggle on ariaLabel={t('settings.auto.turn_off', { name })} onChange={onTurnOff} />
    </li>
  )
}

function NoAutoUpdates() {
  const { t } = useI18n()

  return (
    <div className="empty-state">
      <IconRefresh size={22} />
      <p className="empty-title">{t('settings.auto.empty.title')}</p>
      <p className="ink-3 small">{t('settings.auto.empty.body')}</p>
    </div>
  )
}

export function AutoUpdatePane({ selectedPrinter, onOpenPlugin }: AutoUpdatePaneProps) {
  const { t } = useI18n()
  const { plugins } = useCatalog()
  const autoUpdates = useAutoUpdatePlugins()
  const channelPrefs = useChannelPrefs()

  return (
    <section className="settings-pane">
      <header className="settings-pane-head">
        <h3 className="settings-pane-title">{t('settings.auto.title')}</h3>
        <p className="ink-3">{t('settings.auto.hint')}</p>
      </header>
      {autoUpdates.loaded && autoUpdates.pluginIds.length === 0 && <NoAutoUpdates />}
      {autoUpdates.pluginIds.length > 0 && (
        <ul className="settings-group">
          {autoUpdates.pluginIds.map((pluginId) => (
            <AutoUpdateRow
              key={pluginId}
              pluginId={pluginId}
              plugin={plugins.find((plugin) => plugin.id === pluginId)}
              channel={channelPrefs.ceilingFor(pluginId)}
              installedVersion={selectedPrinter?.installedVersions?.[pluginId]}
              onTurnOff={() => autoUpdates.setAutoUpdate(pluginId, false)}
              onOpen={() => onOpenPlugin(pluginId)}
            />
          ))}
        </ul>
      )}
    </section>
  )
}
