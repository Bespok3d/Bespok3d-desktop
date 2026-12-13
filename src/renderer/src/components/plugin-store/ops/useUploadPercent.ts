// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect } from 'react'
import { uploadPercent } from '../../upload/progress'

// How far the bytes of the running install have travelled to the printer, or null once they all have
// (and before any has). The feed is per printer, so the caller says which plugin it belongs to.
export function useUploadPercent(printerId: string | undefined): number | null {
  const [percent, setPercent] = useState<number | null>(null)
  useEffect(() => {
    if (!printerId) return

    const unsubscribe = window.b3d.store.onUploadProgress((event) => {
      if (event.printerId !== printerId) return
      const finished = event.sent >= event.total
      setPercent(finished ? null : uploadPercent({ sent: event.sent, total: event.total, bytesPerSecond: 0 }))
    })

    return unsubscribe
  }, [printerId])

  return percent
}
