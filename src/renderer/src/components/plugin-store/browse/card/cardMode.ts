// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

export type CardMode = 'idle' | 'working' | 'settings' | 'error' | 'done'

interface CardModeInput {
  phase: 'idle' | 'working' | 'done' | 'error'
  awaitingSettings?: boolean
  justInstalled?: boolean
}

// What the card's foot shows. Waiting for settings outranks everything: nothing runs until they are in.
export function cardMode({ phase, awaitingSettings, justInstalled }: CardModeInput): CardMode {
  if (awaitingSettings) return 'settings'
  if (phase === 'working') return 'working'
  if (phase === 'error') return 'error'
  if (justInstalled) return 'done'

  return 'idle'
}
