// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import './auto-update.css'
import type { Plugin, Printer, ReleaseChannel } from '../../../data/types'
import { useCatalog } from '../../../data/catalog'
import { useI18n } from '../../../i18n/context'
import { versionLabel } from '../../../utils/version'
import { Group } from '../../common/Group'
import { Row } from '../../common/Row'
import { Toggle } from '../../common/Toggle'
import { Button } from '../../common/Button'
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
  const controls = (
    <>
      {plugin && <Button variant="ghost" size="sm" onClick={onOpen}>{t('btn.open')}</Button>}
      <Toggle on ariaLabel={t('set.auto_update.turn_off', { name })} onChange={onTurnOff} />
    </>
  )

  return (
    <Row className="auto-update-row" icon={<PluginCategoryIcon category={plugin?.category ?? ''} size={18} />} controls={controls}>
      <div className="set-row-label">{name}<ChannelMark channel={channel} size="sm" /></div>
      {installedVersion && <div className="set-row-hint mono">{versionLabel(t, installedVersion)}</div>}
    </Row>
  )
}

export function AutoUpdatePane({ selectedPrinter, onOpenPlugin }: AutoUpdatePaneProps) {
  const { t } = useI18n()
  const { plugins } = useCatalog()
  const autoUpdates = useAutoUpdatePlugins()
  const channelPrefs = useChannelPrefs()

  return (
    <>
      <div className="set-pane-intro">{t('set.auto_update.hint')}</div>
      <Group>
        {autoUpdates.loaded && autoUpdates.pluginIds.length === 0 && (
          <div className="set-empty">
            <div className="set-row-label">{t('set.auto_update.empty_title')}</div>
            <div>{t('set.auto_update.empty_body')}</div>
          </div>
        )}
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
      </Group>
    </>
  )
}
