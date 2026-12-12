// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import { useAdapterSet } from '../../hooks/adapters'
import { useCatalog } from '../../data/catalog'
import { adapterNoticeItems } from './adapter-notices'
import type { Notice } from './notices'

export interface AdapterNotices {
  adapterNotices: Notice[]
  applyAdapterOffer: (adapterId: string) => void
}

type FailedApplies = Record<string, number>

function withoutAdapter(failedApplies: FailedApplies, adapterId: string): FailedApplies {
  return Object.fromEntries(Object.entries(failedApplies).filter(([failedId]) => failedId !== adapterId))
}

// Pressing the button swaps the copy, then reads the catalog again, so the notice leaves and every
// screen shows the version the user now holds. A failure leaves the offer up, so they can press again,
// and tells them in a notice of its own.
export function useAdapterNotices(): AdapterNotices {
  const adapters = useAdapterSet()
  const { refresh } = useCatalog()
  const [failedApplies, setFailedApplies] = useState<FailedApplies>({})

  function reportApplyFailure(adapterId: string, error: unknown): void {
    console.error('The adapter the user chose could not be put in place:', error)
    setFailedApplies((current) => ({ ...current, [adapterId]: Date.now() }))
  }

  function applyAdapterOffer(adapterId: string): void {
    setFailedApplies((current) => withoutAdapter(current, adapterId))
    window.b3d.printers.adapterApplyOffer(adapterId).then(refresh, (error: unknown) => reportApplyFailure(adapterId, error))
  }

  return { adapterNotices: adapterNoticeItems(adapters, failedApplies), applyAdapterOffer }
}
