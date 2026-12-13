// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import type { PluginConfigField } from '../../../data/types'
import type { TFunction } from '../../../i18n'
import type { ScopeChoice, ScopeFlipHandler } from '../../../data/plugin-vars'
import { PRIMARY_PORT } from '../../../data/ports/allocator'
import type { PortClaim } from '../../../data/ports'
import { httpPortError, httpPortValue } from '../../../data/ports'
import { configAddressError } from '../../../data/address'
import { masksValue, settingLabels, toggleOffValue, toggleOnValue } from '../../../data/plugin-config'
import { useI18n } from '../../../i18n/context'
import { formatDateTime } from '../../../utils/datetime'
import { knownFailureText } from '../../../utils/knownFailures'
import { codedRefusalText } from '../../../utils/refusal-text'
import { missingSettings } from '../../../../../main/store/missing-setting'
import { displacedMissingSettings } from '../../../data/ports/displaced-refusal'
import { Button } from '../../common/Button'
import { Explainer } from '../../common/content/Explainer'
import { useAsyncAction } from '../../common/hooks/useAsyncAction'
import { FieldInput } from './field-input'
import { ConfigNote } from './config-note'
import { ScopeNotes, ScopeSwitch } from './scope-control'
import { useReportedDraft } from './use-reported-draft'
import { settingLocked } from './values'
import type { ConfiguredField } from './values'
import type { ConfigTruthTier } from './config-truth'

// The two port roles as buttons: each only sets the port the field shows, so the printer is written
// to by Update config (or the install) like every other edit, never by the click itself. Standing
// down needs somewhere to stand down to, so it is offered only when another web UI can take port 80.
function PortRoleButtons({ value, portClaim, onChange }: { value: string; portClaim?: PortClaim; onChange: (next: string) => void }) {
  const { t } = useI18n()
  if (!portClaim) return null
  const portWhenSecondary = portClaim.steppedDownPort()
  const isPrimary = Number(value) === PRIMARY_PORT

  return (
    <div className="config-port-roles">
      <Button variant="outline" size="sm" disabled={isPrimary} onClick={() => onChange(String(PRIMARY_PORT))}>
        {t('store.make_primary')}
      </Button>
      {portWhenSecondary !== null && (
        <Button variant="outline" size="sm" disabled={!isPrimary} onClick={() => onChange(String(portWhenSecondary))}>
          {t('store.make_secondary')}
        </Button>
      )}
    </div>
  )
}

// A secret is never shown back: the row says one is set, and editing it starts from the masked input.
const SECRET_MASK = '\u2022'.repeat(8)

// A toggle's saved text is the plugin's own word for on or off ("1", "0"), which tells the user nothing.
function shownValue(t: TFunction, field: PluginConfigField, value: string, emptyLabel: string): string {
  if (!value) return emptyLabel
  if (masksValue(field)) return SECRET_MASK
  if (field.type !== 'toggle') return value
  if (value === toggleOnValue(field)) return t('store.config_on')
  if (value === toggleOffValue(field)) return t('store.config_off')

  return value
}

function ConfigRow({ field, value, formValues, emptyLabel, editing, locked, scope, scopeDisabledChoice, onEdit, onChange, onScopeChange, portClaim }: {
  field: ConfiguredField; value: string; formValues: Record<string, string>; emptyLabel: string; editing: boolean; locked: boolean
  scope?: ScopeChoice; scopeDisabledChoice?: ScopeChoice
  onEdit: () => void; onChange: (next: string) => void
  onScopeChange?: ScopeFlipHandler; portClaim?: PortClaim
}) {
  const { t } = useI18n()
  const canEdit = !locked
  const isPort = field.type === 'http-port'
  const scopeChosen = editing && canEdit && scope && onScopeChange

  return (
    <div className="cfg-field">
      <div className="cfg-label-row">
        <label className="cfg-label">
          {field.label}
          {field.required && <span className="req" aria-hidden="true"> *</span>}
        </label>
        {field.isNew && <span className="pick-tag">{t('panel.config.new')}</span>}
        {scopeChosen && <ScopeSwitch field={field} scope={scope} disabledChoice={scopeDisabledChoice} onScopeChange={(fieldKey, choice) => onScopeChange(fieldKey, choice, value)} />}
      </div>
      {editing && canEdit
        ? <FieldInput field={field} value={value} formValues={formValues} onChange={onChange} />
        : (
          <button className="input mono" disabled={!canEdit} onClick={onEdit}>
            {shownValue(t, field, value, emptyLabel)}
          </button>
        )}
      {isPort && editing && canEdit && <PortRoleButtons value={value} portClaim={portClaim} onChange={onChange} />}
      {scopeChosen && <ScopeNotes field={field} scope={scope} />}
      {field.hint && <span className="ink-3 small">{field.hint}</span>}
    </div>
  )
}

// One line explaining the scope control's current reach, so it never just greys out or acts on a
// preference without saying so: no printer selected = per-printer choices need one; printer
// selected but offline = changes are preferences until the printer can be reached.
function ScopeContextNote({ printerSelected, printerConnected }: { printerSelected: boolean; printerConnected: boolean }) {
  const { t } = useI18n()
  if (!printerSelected) return <ConfigNote tone="info">{t('store.scope_note_select_printer')}</ConfigNote>
  if (!printerConnected) return <ConfigNote tone="info">{t('store.config_offline_note')}</ConfigNote>

  return null
}

// The provenance line under the truth-ladder values: tier 'applied' marks the values as this
// computer's last send (they may be outdated), tier 'unknown' says outright that nothing could be
// read. Tier 'live' (and the pre-install form) needs no caveat.
function TruthMarker({ tier, appliedAt }: { tier?: ConfigTruthTier; appliedAt?: string }) {
  const { t } = useI18n()
  if (tier === 'applied') {
    return <ConfigNote tone="info">{t('panel.config.last_sent', { when: appliedAt ? formatDateTime(appliedAt) : '?' })}</ConfigNote>
  }
  if (tier === 'unknown') return <ConfigNote tone="warn">{t('store.config_unknown_note')}</ConfigNote>

  return null
}

// This view has no report, so a known failure keeps its raw words one click away for whoever must quote them.
// A setting the printer refused for having no value is no fault at all: it is named, to be filled in,
// with the plugin it belongs to when that is a web UI this Apply moved off its port, each one named.
function ApplyFailure({ applyError, fields }: { applyError: string; fields: PluginConfigField[] }) {
  const { t } = useI18n()
  const displacedRefusals = displacedMissingSettings(applyError)
  if (displacedRefusals) return <>{displacedRefusals.map((refusal) => t('store.config_missing_setting_other', { plugin: refusal.pluginTitle, settings: refusal.settings })).join(' ')}</>
  const settingNames = missingSettings(applyError)
  if (settingNames) return <>{t('store.config_missing_setting', { settings: settingLabels(fields, settingNames) })}</>
  const refusal = codedRefusalText(t, applyError)
  if (refusal !== null) return <>{refusal}</>
  const words = knownFailureText(applyError, t)
  if (!words) return <>{applyError}</>

  return <Explainer brief={words} detail={<code>{applyError}</code>} />
}

// What the port field tells the user right now: why the port cannot be used at all, and, when it
// can, which other web UI steps aside for it.
function portNotices(t: TFunction, fields: PluginConfigField[], shown: Record<string, string>, portClaim?: PortClaim) {
  const problem = httpPortError(fields, shown)
  const claimedPort = httpPortValue(fields, shown)

  return {
    error: problem && t(problem.key, problem.params),
    swap: claimedPort !== null && !problem ? portClaim?.swapNote(claimedPort) ?? null : null,
  }
}

export function PluginConfigSection({ fields, current, tier, appliedAt, installed, printerId, printerSelected, pluginId, scopes, onScopeChange, portClaim, onValuesChange, onApplied }: {
  fields: ConfiguredField[]
  current: Record<string, string>
  // Truth-ladder provenance of `current` for an installed plugin; undefined on the pre-install form.
  tier?: ConfigTruthTier
  appliedAt?: string
  installed: boolean
  // The MANAGED printer handle (live daemon ops: reconfigure). Absent when the printer is offline.
  printerId?: string
  // Whether any printer is behind the panel, whatever its status: scope choices bind to it via the
  // App-bound save path even while it is offline (they are preferences, not device writes).
  printerSelected?: boolean
  pluginId: string
  // Per-field scope choices (owned by the panel, so a completed install can persist them too). The
  // scope control renders whenever a change handler is threaded; with no printer selected the
  // "This printer" choice is disabled and the section note says why. A flip reports the field's
  // shown value along so the owner can persist it immediately.
  scopes?: Record<string, ScopeChoice>
  onScopeChange?: ScopeFlipHandler
  // How this form hands over a port another installed UI holds: the note, then the move.
  portClaim?: PortClaim
  onValuesChange?: (values: Record<string, string>) => void
  onApplied?: (values: Record<string, string>, installedIds: string[]) => void
}) {
  const { t } = useI18n()
  // A managed handle implies a selected printer; the explicit prop only matters for the offline
  // case (selected but unreachable), so callers without that distinction stay correct.
  const printerInContext = printerSelected ?? printerId !== undefined
  // Drafts are proposals, so they seed complete: a field the truth cannot vouch for starts from its
  // default (same as a fresh install form) rather than an unsendable hole in the payload.
  const { draft, setField, restoreSaved } = useReportedDraft(fields, current, onValuesChange)
  const [editing, setEditing] = useState(!installed)
  const dirty = fields.some((field) => draft[field.key] !== current[field.key])
  const shown = editing ? draft : current
  const claimedPort = httpPortValue(fields, shown)
  const { error: portError, swap } = portNotices(t, fields, shown, portClaim)
  const addressError = configAddressError(fields, shown)
  const emptyLabel = tier === 'unknown' ? t('store.config_unknown') : t('store.config_unset')
  const { busy: applying, error: applyError, run: apply } = useAsyncAction(async () => {
    if (!printerId) return
    if (claimedPort !== null) await portClaim?.claim(claimedPort)
    const result = await window.b3d.store.reconfigure(printerId, pluginId, draft)
    onApplied?.(draft, result.installedIds)
    setEditing(false)
  })

  function startEditing() {
    restoreSaved()
    setEditing(true)
  }
  function cancel() {
    restoreSaved()
    setEditing(false)
  }

  return (
    <div className="cfg-form">
      <h3>{t('store.config_required')}</h3>
      {onScopeChange && <ScopeContextNote printerSelected={printerInContext} printerConnected={!!printerId} />}
      {fields.map((field) => (
          <ConfigRow
            key={field.key}
            field={field}
            value={shown[field.key] ?? ''}
            formValues={shown}
            emptyLabel={emptyLabel}
            editing={editing}
            locked={settingLocked(field, installed, tier === 'live' ? current : undefined)}
            scope={scopes?.[field.key] ?? field.scope}
            scopeDisabledChoice={printerInContext ? undefined : 'printer'}
            onEdit={startEditing}
            onChange={(next) => setField(field.key, next)}
            onScopeChange={onScopeChange}
            portClaim={portClaim}
          />
      ))}
      {!editing && <TruthMarker tier={tier} appliedAt={appliedAt} />}
      {portError && editing && <ConfigNote tone="warn">{portError}</ConfigNote>}
      {swap && editing && <ConfigNote tone="info">{t(installed ? 'store.port_swap_note' : 'store.port_swap_note_install', { other: swap.name, port: swap.port })}</ConfigNote>}
      {applyError && editing && <ConfigNote tone="warn"><ApplyFailure applyError={applyError} fields={fields} /></ConfigNote>}
      {installed && editing && dirty && (
        <div className="cfg-actions">
          <Button variant="outline" size="sm" onClick={cancel} disabled={applying}>{t('btn.cancel')}</Button>
          <Button variant="primary" size="sm" className="btn-primary btn-sm" onClick={apply} disabled={applying || !!portError || !!addressError || !printerId}>{t('store.update_config')}</Button>
        </div>
      )}
    </div>
  )
}
