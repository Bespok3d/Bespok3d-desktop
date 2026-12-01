// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect } from 'react'
import type { Section } from '../components/settings'

// The app menu's three ways into Settings: "Settings…" (Cmd+, / Ctrl+,) opens it where the header's
// gear would, "Check for Updates…" opens the Update pane, and "About" opens the About pane.
export function useMenuOpensSettings(openSettingsAt: (pane: Section | undefined) => void): void {
  function subscribeSettings() {
    return window.b3d.onOpenSettings(() => openSettingsAt(undefined))
  }
  useEffect(subscribeSettings, [])
  function subscribeUpdate() {
    return window.b3d.appUpdate.onOpenSettings(() => openSettingsAt('update'))
  }
  useEffect(subscribeUpdate, [])
  function subscribeAbout() {
    return window.b3d.onOpenAbout(() => openSettingsAt('about'))
  }
  useEffect(subscribeAbout, [])
}
