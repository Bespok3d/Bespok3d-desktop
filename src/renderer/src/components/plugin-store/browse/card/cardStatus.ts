// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { StatusKind } from '../../../common/badges/StatusPill'

interface CardStatusInput {
  installed: boolean
  hasUpdate: boolean
  deactivated?: boolean
  queued?: boolean
}

// The pill on the card: disabled outranks an update, a queued install outranks what is on the printer
// now, because it is the thing about to happen.
export function cardStatus({ installed, hasUpdate, deactivated, queued }: CardStatusInput): StatusKind | null {
  if (deactivated) return 'disabled'
  if (queued) return 'queued'
  if (hasUpdate) return 'update'
  if (installed) return 'installed'

  return null
}
