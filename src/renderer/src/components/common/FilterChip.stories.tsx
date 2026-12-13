// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import { FilterChip } from './FilterChip'
import { makeT } from '../../i18n'

export default { title: 'Common / Filter chip' }

const t = makeT('en')

function Interactive({ startOn }: { startOn: boolean }) {
  const [on, setOn] = useState(startOn)

  return <div className="filter-group"><FilterChip active={on} onClick={() => setOn(!on)}>{t('filter.printer_specific')}</FilterChip></div>
}

export function Off() {
  return <Interactive startOn={false} />
}

export function On() {
  return <Interactive startOn />
}
