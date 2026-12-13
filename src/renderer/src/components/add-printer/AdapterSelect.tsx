// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useI18n } from '../../i18n/context'
import { NO_ADAPTER, isListedAdapter } from './adapterChoice'
import './add-printer.css'

interface AdapterSelectProps {
  // The adapters this build actually registered, read over IPC by the form. Offering anything else
  // would let someone pick an adapter enrollment then fails to find.
  adapters: AdapterInfo[]
  adapterId: string
  onChange: (adapterId: string) => void
}

// An id missing from the list (none claims the picked printer, or the chosen one was pulled) shows as
// a prompt, since a select with no matching option would show the first adapter as if it were chosen.
function shownAdapterId(adapters: AdapterInfo[], adapterId: string): string {
  return isListedAdapter(adapters, adapterId) ? adapterId : NO_ADAPTER
}

function ChoosePrompt({ adapters, shownId }: { adapters: AdapterInfo[]; shownId: string }) {
  const { t } = useI18n()
  if (adapters.length === 0 || shownId !== NO_ADAPTER) return null

  return <option value={NO_ADAPTER} disabled>{t('add.adapter_choose')}</option>
}

export function AdapterSelect({ adapters, adapterId, onChange }: AdapterSelectProps) {
  const { t } = useI18n()
  if (adapters.length === 0) return <div className="u-hint">{t('adapters.none')}</div>

  const shownId = shownAdapterId(adapters, adapterId)

  return (
    <>
      <select
        className="ap-select u-w-full"
        value={shownId}
        onChange={(event) => onChange(event.target.value)}
      >
        <ChoosePrompt adapters={adapters} shownId={shownId} />
        {adapters.map((adapter) => (
          <option key={adapter.id} value={adapter.id}>
            {adapter.title} · {adapter.vendor}
          </option>
        ))}
      </select>
      <div className="u-hint u-mt-1">
        {adapters.find((adapter) => adapter.id === adapterId)?.description}
      </div>
    </>
  )
}
