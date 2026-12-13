// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReleaseChannel } from '../../data/types'
import { CHANNEL_ORDER } from '../../data/catalog/bundled'

// The channels switched on, in channel order: every channel the settings have not switched off.
export function enabledFrom(disabledChannels: ReleaseChannel[]): ReleaseChannel[] {
  return CHANNEL_ORDER.filter((channel) => !disabledChannels.includes(channel))
}

export function disabledFrom(enabledChannels: ReleaseChannel[]): ReleaseChannel[] {
  return CHANNEL_ORDER.filter((channel) => !enabledChannels.includes(channel))
}

// The default must be a channel that is on: a default switched off moves to the first channel still
// on. With every channel off there is nothing to move to, and Save stays off until one is back.
export function fallbackDefault(enabledChannels: ReleaseChannel[], current: ReleaseChannel): ReleaseChannel {
  if (enabledChannels.includes(current)) return current

  return CHANNEL_ORDER.find((channel) => enabledChannels.includes(channel)) ?? current
}

export function withSwitch(enabledChannels: ReleaseChannel[], channel: ReleaseChannel, on: boolean): ReleaseChannel[] {
  const others = enabledChannels.filter((enabled) => enabled !== channel)

  return CHANNEL_ORDER.filter((ordered) => others.includes(ordered) || (on && ordered === channel))
}
