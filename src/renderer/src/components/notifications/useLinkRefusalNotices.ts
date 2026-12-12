// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react'
import { linkRefusalNoticeItems } from './link-refusal-notices'
import type { RefusedLink } from './link-refusal-notices'
import type { Notice } from './notices'

// The links the app refused since it started, one notice each.
export function useLinkRefusalNotices(): Notice[] {
  const [refusedLinks, setRefusedLinks] = useState<RefusedLink[]>([])

  function listenForRefusals() {
    return window.b3d.onLinkRefused((refusal) => setRefusedLinks((current) => [...current, { refusal, refusedAt: Date.now() }]))
  }
  useEffect(listenForRefusals, [])

  return linkRefusalNoticeItems(refusedLinks)
}
