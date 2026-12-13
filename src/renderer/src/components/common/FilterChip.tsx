// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react'
import cx from '../../utils/cx'

interface FilterChipProps {
  active: boolean
  onClick: () => void
  title?: string
  children: ReactNode
}

// A chip in a filter or sort row, pressed while its choice is on. The caller passes the localized label.
export function FilterChip({ active, onClick, title, children }: FilterChipProps) {
  return (
    <button type="button" className={cx('filter-chip', active && 'active')} aria-pressed={active} title={title} onClick={onClick}>
      {children}
    </button>
  )
}
