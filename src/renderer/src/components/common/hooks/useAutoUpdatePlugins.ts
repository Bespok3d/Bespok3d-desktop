// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import { useAsyncEffect } from './useAsyncEffect'

// The plugins whose updates on their own channel install without asking, as the settings keep them.
export interface AutoUpdatePlugins {
  isAutoUpdated: (pluginId: string) => boolean
  setAutoUpdate: (pluginId: string, on: boolean) => void
}

export function useAutoUpdatePlugins(): AutoUpdatePlugins {
  const [pluginIds, setPluginIds] = useState<string[]>([])
  useAsyncEffect(async (stale) => {
    const settings = await window.b3d.settings.get()
    if (stale()) return
    setPluginIds(settings.autoUpdatePlugins ?? [])
  }, [])
  function setAutoUpdate(pluginId: string, on: boolean) {
    const without = pluginIds.filter((id) => id !== pluginId)
    const next = on ? [...without, pluginId] : without
    setPluginIds(next)
    void window.b3d.settings.set({ autoUpdatePlugins: next })
  }

  return { isAutoUpdated: (pluginId) => pluginIds.includes(pluginId), setAutoUpdate }
}
