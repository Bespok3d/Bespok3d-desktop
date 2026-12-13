// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { TrustTier } from '../../../data/types'
import { useI18n } from '../../../i18n/context'
import { IconAlert, IconShield, IconShieldQ } from '../../../design-system/icons'

// Trust is information, not a channel: one neutral grey for every tier, so colour stays the channel's
// language alone. Only a signature that failed to match keeps the warning tone (styled on data-trust).
interface TrustPillProps {
  trust: TrustTier
  // The shield glyph (cards + the panel head show it; the dense source/repository rows do not).
  icon?: boolean
  // The long-form label ("Bespok3d project") instead of the short tier name ("Project").
  full?: boolean
  title?: string
}

// Nobody vouched for this gets a question mark; a signature that was served and did not match gets the
// alert glyph, because that one is not a gap in the paperwork, it is a mismatch worth looking into.
function glyphFor(trust: TrustTier) {
  if (trust === 'failed') return IconAlert
  if (trust === 'any' || trust === 'unknown') return IconShieldQ

  return IconShield
}

const TRUST_LEVEL: Record<TrustTier, number> = { failed: 0, unknown: 0, any: 1, community: 2, project: 3, manufacturer: 4 }

export function TrustPill({ trust, icon, full, title }: TrustPillProps) {
  const { t } = useI18n()
  const ShieldIcon = glyphFor(trust)
  const label = t(full ? `trust.${trust}.full` : `trust.${trust}`)

  return (
    <span className="trust-pill" data-trust={trust} data-level={TRUST_LEVEL[trust]} title={title}>
      {icon && <ShieldIcon size={11} />}{label}
    </span>
  )
}
