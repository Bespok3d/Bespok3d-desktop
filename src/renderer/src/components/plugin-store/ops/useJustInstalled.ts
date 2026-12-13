// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, useEffect, useRef } from 'react'

// How long a card keeps saying "just installed" before it goes back to its idle look.
export const JUST_INSTALLED_MS = 6000

export interface JustInstalled {
  ids: ReadonlySet<string>
  mark: (pluginId: string) => void
  clear: (pluginId: string) => void
}

export function useJustInstalled(): JustInstalled {
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set())
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  function clear(pluginId: string) {
    clearTimeout(timers.current.get(pluginId))
    timers.current.delete(pluginId)
    setIds((prev) => new Set([...prev].filter((id) => id !== pluginId)))
  }
  function mark(pluginId: string) {
    clearTimeout(timers.current.get(pluginId))
    timers.current.set(pluginId, setTimeout(() => clear(pluginId), JUST_INSTALLED_MS))
    setIds((prev) => new Set(prev).add(pluginId))
  }
  useEffect(() => () => timers.current.forEach((timer) => clearTimeout(timer)), [])

  return { ids, mark, clear }
}
