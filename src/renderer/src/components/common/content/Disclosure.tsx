// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import type { ReactNode } from 'react'
import { IconChevron } from '../../../design-system/icons'

// A labelled toggle that keeps its content out of sight until the reader asks for it.
export function Disclosure({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)

  return (
    <div className="disclosure">
      <button type="button" className="disclosure-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        <IconChevron size={13} />
        {label}
      </button>
      {open && children}
    </div>
  )
}
