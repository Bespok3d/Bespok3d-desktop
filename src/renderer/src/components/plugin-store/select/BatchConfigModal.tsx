// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import type { Plugin, PluginConfigField } from '../../../data/types'
import type { ScopeChoice } from '../../../data/plugin-vars'
import { useI18n } from '../../../i18n/context'
import { Button } from '../../common/Button'
import { Modal } from '../../common/overlay/Modal'
import { FieldInput, ScopeControl, configComplete } from '../config/config-form'
import { ConfigNote } from '../config/config-note'
import { NewSettingsNote } from '../config/new-settings-note'
import { configAddressError } from '../../../data/address'
import { capturedFields, initialBatchValues } from './batch-install'
import type { CapturedPluginValues } from './batch-install'
import { batchPortError } from './batch-ports'
import type { BatchPortScreen, PortHolder } from './batch-ports'

export type BatchConfigPurpose = 'install' | 'update'

const PURPOSE_TEXT = {
  install: { body: 'batch_config.body', confirm: 'batch_config.install' },
  update: { body: 'batch_config.update_body', confirm: 'batch_config.update' },
} as const

function valuesUsable(fields: PluginConfigField[], values: Record<string, string>, portError: string | null): boolean {
  return configComplete(fields, values) && !configAddressError(fields, values) && !portError
}

// One selected plugin's config fields on the batch-capture screen. Reuses the same FieldInput (and,
// when scope choices are threaded, the same ScopeControl) the per-plugin panel uses, so a field
// renders identically here and there.
function PluginConfigGroup({ plugin, fields, newOptionalFields = [], values, installVars, portError, scopes, onField, onScopeChange }: {
  plugin: Plugin
  fields: PluginConfigField[]
  newOptionalFields?: PluginConfigField[]
  values: Record<string, string>
  // What the batch installs with beside the captured values, so a field checked against another
  // setting (a host at its port) is checked against the one the install will use.
  installVars: Record<string, string>
  portError: string | null
  scopes?: Record<string, ScopeChoice>
  onField: (key: string, value: string) => void
  onScopeChange?: (fieldKey: string, choice: ScopeChoice) => void
}) {
  return (
    <div className="batch-config-group">
      <div className="batch-config-plugin">{plugin.title}</div>
      <NewSettingsNote fields={newOptionalFields} />
      <div className="cfg-form">
        {fields.map((field) => (
          <div key={field.key} className="cfg-field">
            <div className="cfg-label-row">
              <label className="cfg-label">{field.label}{field.required && <span className="req" aria-hidden="true"> *</span>}</label>
            </div>
            <FieldInput field={field} value={values[field.key] ?? ''} formValues={{ ...installVars, ...values }} onChange={(next) => onField(field.key, next)} />
            {scopes && onScopeChange && (
              <ScopeControl field={field} scope={scopes[field.key] ?? field.scope} onScopeChange={onScopeChange} />
            )}
            {field.hint && <span className="ink-3 small">{field.hint}</span>}
          </div>
        ))}
      </div>
      {portError && <ConfigNote tone="warn">{portError}</ConfigNote>}
    </div>
  )
}

// Collect the values the selected plugins need before a batch install. Install stays disabled until
// every required field across the set has a value, so the batch never installs a half-configured plugin.
// The per-field scope control (All printers / This printer) renders when the flow threads scope
// choices (both production flows do); the choices stay flow-state until the capture is confirmed,
// so a cancelled batch saves nothing, values and scopes alike.
export function BatchConfigModal({ plugins, savedVars, knownValues, shownFields, newOptionalFields, installedPortHolders = [], purpose = 'install', busy, scopes, onScopeChange, onCancel, onConfirm }: {
  plugins: Plugin[]
  savedVars: Record<string, string>
  knownValues?: CapturedPluginValues
  // The fields to show per plugin id, when the flow picks them; else every setting the user may set.
  shownFields?: Record<string, PluginConfigField[]>
  // The settings an update's new version added that may stay as they come, per plugin id.
  newOptionalFields?: Record<string, PluginConfigField[]>
  // The web ports installed UIs hold, refused for a member here since a batch cannot move that UI.
  installedPortHolders?: PortHolder[]
  purpose?: BatchConfigPurpose
  busy: boolean
  scopes?: Record<string, ScopeChoice>
  onScopeChange?: (fieldKey: string, choice: ScopeChoice) => void
  onCancel: () => void
  onConfirm: (captured: CapturedPluginValues) => void
}) {
  const { t } = useI18n()
  const [values, setValues] = useState(() => initialBatchValues(plugins, savedVars, knownValues, shownFields))
  const text = PURPOSE_TEXT[purpose]
  const portScreen: BatchPortScreen = { members: plugins, values, installedHolders: installedPortHolders }
  const portErrors = Object.fromEntries(plugins.map((plugin) => [plugin.id, batchPortError(t, plugin, capturedFields(plugin, shownFields), portScreen)]))
  const ready = plugins.every((plugin) => valuesUsable(capturedFields(plugin, shownFields), values[plugin.id] ?? {}, portErrors[plugin.id]))

  function setField(pluginId: string, key: string, value: string) {
    setValues((previous) => ({ ...previous, [pluginId]: { ...previous[pluginId], [key]: value } }))
  }

  return (
    <Modal onClose={onCancel} className="batch-config-modal">
      <div className="modal-head">
        <h2>{t('batch_config.title')}</h2>
        <p>{t(text.body)}</p>
      </div>
      <div className="batch-config-scroll">
        {plugins.map((plugin) => (
          <PluginConfigGroup key={plugin.id} plugin={plugin} fields={capturedFields(plugin, shownFields)} newOptionalFields={newOptionalFields?.[plugin.id]} values={values[plugin.id] ?? {}} installVars={{ ...savedVars, ...knownValues?.[plugin.id] }} portError={portErrors[plugin.id]} scopes={scopes} onField={(key, value) => setField(plugin.id, key, value)} onScopeChange={onScopeChange} />
        ))}
      </div>
      <div className="batch-config-foot">
        <Button variant="outline" onClick={onCancel} disabled={busy}>{t('btn.cancel')}</Button>
        <Button variant="primary" onClick={() => onConfirm(values)} disabled={!ready || busy}>
          {t(text.confirm, { count: plugins.length })}
        </Button>
      </div>
    </Modal>
  )
}
