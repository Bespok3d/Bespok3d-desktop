// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import { useAsyncEffect } from './useAsyncEffect'

// The plugins whose updates on their own channel install without asking, as the settings keep them.
export interface AutoUpdatePlugins {
  pluginIds: string[]
  // The saved list has been read; until then an empty list means "not known yet", not "none".
  loaded: boolean
  isAutoUpdated: (pluginId: string) => boolean
  setAutoUpdate: (pluginId: string, on: boolean) => void
}

function withAutoUpdate(pluginIds: string[], pluginId: string, on: boolean): string[] {
  const without = pluginIds.filter((id) => id !== pluginId)

  return on ? [...without, pluginId] : without
}

// Re-reads the saved list before writing it back: the toggle can be flipped before this hook's own read
// lands, or after another screen changed the list, and writing a stale copy would drop other plugins.
async function saveAutoUpdate(pluginId: string, on: boolean): Promise<string[]> {
  const settings = await window.b3d.settings.get()
  const saved = withAutoUpdate(settings.autoUpdatePlugins ?? [], pluginId, on)
  await window.b3d.settings.set({ autoUpdatePlugins: saved })

  return saved
}

export function useAutoUpdatePlugins(): AutoUpdatePlugins {
  const [pluginIds, setPluginIds] = useState<string[]>([])
  const [loaded, setLoaded] = useState(false)
  useAsyncEffect(async (stale) => {
    const settings = await window.b3d.settings.get()
    if (stale()) return
    setPluginIds(settings.autoUpdatePlugins ?? [])
    setLoaded(true)
  }, [])
  function setAutoUpdate(pluginId: string, on: boolean) {
    setPluginIds((current) => withAutoUpdate(current, pluginId, on))
    // The first read can land after this flip and show the old list; the written list replaces it.
    void saveAutoUpdate(pluginId, on).then(setPluginIds)
  }

  return { pluginIds, loaded, isAutoUpdated: (pluginId) => pluginIds.includes(pluginId), setAutoUpdate }
}
