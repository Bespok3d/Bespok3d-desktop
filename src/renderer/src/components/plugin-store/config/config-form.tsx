// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import type { Plugin, PluginConfigField } from '../../../data/types'
import type { ScopeChoice, ScopeFlipHandler } from '../../../data/plugin-vars'
import type { PortClaim } from '../../../data/ports'
import { useI18n } from '../../../i18n/context'
import { useAsyncResource } from '../../common/hooks/useAsyncResource'
import { PluginConfigSection } from './config-section'
import { configTruth } from './config-truth'
import { NewSettingsNote } from './new-settings-note'
import { newOptionalSettings } from './values'
import type { ConfiguredField } from './values'
import { ConfigNote } from './config-note'

export { FieldInput } from './field-input'
export { PluginConfigSection } from './config-section'
export { ScopeControl } from './scope-control'
export { initialConfigValues, configComplete, missingRequiredFields } from './values'

interface InstalledConfigProps {
  plugin: Plugin
  printerId?: string
  printerSelected?: boolean
  // Tier 2 of the truth ladder, read from the printer record: what this computer last sent and when.
  appliedVars?: Record<string, string>
  appliedVarsAt?: string
  // Per-field scope choices (panel-owned state) and their change handler, for the edit-mode control.
  scopes?: Record<string, ScopeChoice>
  onScopeChange?: ScopeFlipHandler
  portClaim?: PortClaim
  // Keys of the settings the installed plugin's new version added; their rows carry the new tag.
  newSettingKeys: string[]
  // What is on screen right now, so the panel's own buttons judge that and not the values the plugin
  // was installed with: an address corrected here must free the version switch straight away.
  onValuesChange: (values: Record<string, string>) => void
  onApplied: (values: Record<string, string>) => void
}

function markNewSettings(fields: PluginConfigField[], newSettingKeys: string[]): ConfiguredField[] {
  return fields.map((field) => ({ ...field, isNew: newSettingKeys.includes(field.key) }))
}

// The installed Config tab: displays what the printer actually runs, never the app-global defaults
// map (which is what this computer would send NEXT, not what was applied). Reads the daemon's
// persisted vars as tier 1; a same-session apply immediately becomes the freshest tier-2 record
// while the live value is re-read.
function InstalledConfigArea({ plugin, printerId, printerSelected, appliedVars, appliedVarsAt, scopes, onScopeChange, portClaim, newSettingKeys, onValuesChange, onApplied }: InstalledConfigProps) {
  const { t } = useI18n()
  const pluginId = plugin.id
  const [sessionApplied, setSessionApplied] = useState<{ values: Record<string, string>; at: string } | null>(null)
  const liveConfig = useAsyncResource(
    () => (printerId ? window.b3d.store.pluginConfig(printerId, pluginId) : Promise.resolve(null)),
    [printerId, pluginId],
  )
  if (liveConfig.loading) {
    return (
      <div className="cfg-form">
        <h3>{t('store.config_required')}</h3>
        <ConfigNote tone="info">{t('store.config_loading')}</ConfigNote>
      </div>
    )
  }
  const truth = configTruth(liveConfig.value, sessionApplied?.values ?? appliedVars, sessionApplied?.at ?? appliedVarsAt)

  return (
    <PluginConfigSection
      fields={markNewSettings(plugin.config ?? [], newSettingKeys)}
      current={truth.values}
      tier={truth.tier}
      appliedAt={truth.appliedAt}
      installed
      printerId={printerId}
      printerSelected={printerSelected}
      pluginId={pluginId}
      scopes={scopes}
      onScopeChange={onScopeChange}
      portClaim={portClaim}
      onValuesChange={onValuesChange}
      onApplied={(values) => {
        setSessionApplied({ values, at: new Date().toISOString() })
        liveConfig.reload()
        onApplied(values)
      }}
    />
  )
}

// The plugin detail panel's Config tab body: the pre-install editable form feeding the install vars,
// the truth-ladder view once installed, or nothing when the plugin declares no config. An installed
// plugin whose new version added settings says so first.
export function PanelConfigArea({ plugin, installed, printerId, printerSelected, appliedVars, appliedVarsAt, multiVars, newSettings = [], scopes, onScopeChange, portClaim, onMultiVars, onApplied }: {
  plugin: Plugin; installed: boolean; printerId?: string; printerSelected?: boolean
  appliedVars?: Record<string, string>; appliedVarsAt?: string
  multiVars: Record<string, string>
  // The settings the installed plugin's new version added, which the printer holds no value for yet.
  newSettings?: PluginConfigField[]
  scopes?: Record<string, ScopeChoice>
  onScopeChange?: ScopeFlipHandler
  portClaim?: PortClaim
  onMultiVars: (values: Record<string, string>) => void
  onApplied: (values: Record<string, string>) => void
}) {
  const multiFields = plugin.config
  if (!multiFields) return null
  if (installed) {
    const newOptional = newOptionalSettings(newSettings)

    return (
      <>
        <NewSettingsNote fields={newOptional} />
        <InstalledConfigArea
          plugin={plugin} printerId={printerId} printerSelected={printerSelected} appliedVars={appliedVars} appliedVarsAt={appliedVarsAt}
          scopes={scopes} onScopeChange={onScopeChange} onValuesChange={onMultiVars}
          newSettingKeys={newOptional.map((field) => field.key)}
          portClaim={portClaim} onApplied={onApplied}
        />
      </>
    )
  }

  return (
    <PluginConfigSection
      fields={multiFields}
      current={multiVars}
      installed={false}
      printerId={printerId}
      printerSelected={printerSelected}
      pluginId={plugin.id}
      scopes={scopes}
      onScopeChange={onScopeChange}
      portClaim={portClaim}
      onValuesChange={onMultiVars}
      onApplied={onApplied}
    />
  )
}
