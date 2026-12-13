// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useI18n } from '../../i18n/context'
import './add-printer.css'

interface AdapterSelectProps {
  // The adapters this build actually registered, read over IPC by the form. Offering anything else
  // would let someone pick an adapter enrollment then fails to find. Null until the app has read them,
  // so "no adapters" is never said before the read is back.
  adapters: AdapterInfo[] | null
  adapterId: string
  onChange: (adapterId: string) => void
}

export function AdapterSelect({ adapters, adapterId, onChange }: AdapterSelectProps) {
  const { t } = useI18n()
  if (adapters === null) return null
  if (adapters.length === 0) return <div className="u-hint">{t('adapters.none')}</div>

  return (
    <>
      <select
        className="ap-select u-w-full"
        value={adapterId}
        onChange={(event) => onChange(event.target.value)}
      >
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
