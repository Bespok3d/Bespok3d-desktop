// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react'
import { EMPTY_NOTICE_STATE, withId, withIds, stampSeen, sameSeen, rearmed } from './notice-state'
import type { NoticeState } from './notice-state'

const STORAGE_KEY = 'b3d.noticeState'

function loadState(): NoticeState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)

    return raw ? { ...EMPTY_NOTICE_STATE, ...JSON.parse(raw) } : EMPTY_NOTICE_STATE
  } catch {
    return EMPTY_NOTICE_STATE
  }
}

export interface NoticeStateApi {
  state: NoticeState
  markRead: (id: string) => void
  dismiss: (id: string) => void
  markAllRead: (ids: string[]) => void
  dismissAll: (ids: string[]) => void
  markSeen: (ids: string[]) => void
  rearm: (startsFresh: (id: string) => boolean) => void
}

function saveState(state: NoticeState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // localStorage may be unavailable (private mode, quota); read/dismiss is best-effort.
  }
}

function withSeen(state: NoticeState, ids: string[]): NoticeState {
  const seen = stampSeen(state.seen, ids, Date.now())

  return sameSeen(seen, state.seen) ? state : { ...state, seen }
}

// Every change starts from the latest state, not the one this render saw: two changes in the same
// render (the session re-arm and the first-seen stamp at start) would otherwise undo each other.
export function useNoticeState(): NoticeStateApi {
  const [state, setState] = useState<NoticeState>(loadState)
  useEffect(() => saveState(state), [state])

  return {
    state,
    markRead: (id) => setState((current) => ({ ...current, read: withId(current.read, id) })),
    dismiss: (id) => setState((current) => ({ ...current, dismissed: withId(current.dismissed, id) })),
    markAllRead: (ids) => setState((current) => ({ ...current, read: withIds(current.read, ids) })),
    dismissAll: (ids) => setState((current) => ({ ...current, dismissed: withIds(current.dismissed, ids) })),
    markSeen: (ids) => setState((current) => withSeen(current, ids)),
    rearm: (startsFresh) => setState((current) => rearmed(current, startsFresh)),
  }
}
