// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import type { ReleaseChannel } from '../../../data/types'
import { DEFAULT_PRIMARY_CHANNEL, type CeilingResolver } from '../../../data/channels'
import { useAsyncEffect } from './useAsyncEffect'
import { useLocalStorageState } from './useLocalStorageState'

// The user's channel choices: a global primary (stability ceiling) from settings, plus per-plugin
// overrides kept in localStorage (mirroring savedPluginVars). ceilingFor resolves the effective
// ceiling for one plugin; setPref records an override and clearPref drops it, so the plugin follows the
// global primary again. disabledChannels are global opt-outs.
export interface ChannelPrefs {
  primary: ReleaseChannel
  disabledChannels: ReleaseChannel[]
  prefs: Record<string, ReleaseChannel>
  ceilingFor: CeilingResolver
  setPref: (pluginId: string, channel: ReleaseChannel) => void
  clearPref: (pluginId: string) => void
}

// The channel prefs are read by both the plugin store and the header's update badges, so the hook lives
// in the shared hooks home rather than inside the plugin-store module. Every update surface resolves the
// user's ceiling through this, so a newer build on a riskier channel is never offered as an update.
export function useChannelPrefs(): ChannelPrefs {
  const [primary, setPrimary] = useState<ReleaseChannel>(DEFAULT_PRIMARY_CHANNEL)
  const [disabledChannels, setDisabledChannels] = useState<ReleaseChannel[]>([])
  const [prefs, setPrefs] = useLocalStorageState<Record<string, ReleaseChannel>>('b3d.pluginChannelPrefs', {})
  useAsyncEffect(async (stale) => {
    const settings = await window.b3d.settings.get()
    if (stale()) return
    setPrimary(settings.primaryReleaseChannel ?? DEFAULT_PRIMARY_CHANNEL)
    setDisabledChannels(settings.disabledChannels ?? [])
  }, [])
  function setPref(pluginId: string, channel: ReleaseChannel) {
    setPrefs({ ...prefs, [pluginId]: channel })
  }
  function clearPref(pluginId: string) {
    setPrefs(Object.fromEntries(Object.entries(prefs).filter(([id]) => id !== pluginId)))
  }

  return { primary, disabledChannels, prefs, ceilingFor: (pluginId) => prefs[pluginId] ?? primary, setPref, clearPref }
}
