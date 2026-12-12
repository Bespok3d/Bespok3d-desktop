// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react'
import { useAsyncEffect } from '../common/hooks/useAsyncEffect'
import { unreadableSecretNoticeItems } from './unreadable-secret-notices'
import type { Notice } from './notices'

// Asks once at start, then follows every change, so the notice leaves as soon as the user signs in again.
export function useUnreadableSecretNotices(): Notice[] {
  const [unreadableKeys, setUnreadableKeys] = useState<string[]>([])

  async function checkSavedSecrets(stale: () => boolean) {
    try {
      const found = await window.b3d.gitHost.unreadableSecrets()
      if (!stale()) setUnreadableKeys(found)
    } catch (error: unknown) {
      console.error('The saved sign-in could not be checked:', error)
    }
  }
  useAsyncEffect(checkSavedSecrets, [])

  function followChanges() {
    return window.b3d.gitHost.onUnreadableSecrets(setUnreadableKeys)
  }
  useEffect(followChanges, [])

  return unreadableSecretNoticeItems(unreadableKeys)
}
