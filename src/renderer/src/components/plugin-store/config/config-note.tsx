// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react'
import { IconAlert } from '../../../design-system/icons'

export type ConfigNoteTone = 'warn' | 'info'

// One line under a config field or form: a warning marks something the user may need to fix, an info
// line only explains where the values on screen came from.
export function ConfigNote({ tone, children }: { tone: ConfigNoteTone; children: ReactNode }) {
  return (
    <div className="inline-note" data-tone={tone}>
      {tone === 'warn' && <IconAlert size={13} />}
      <span>{children}</span>
    </div>
  )
}
