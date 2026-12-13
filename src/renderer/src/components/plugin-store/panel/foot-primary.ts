// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

export interface PrimaryInput {
  installed: boolean
  hasUpdate: boolean
  switching: boolean
  newerSameChannel: boolean
  printActive: boolean
  installQueued: boolean
}

const QUEUE_KEYS: Record<string, string> = {
  'btn.install': 'btn.queue_install',
  'btn.update': 'btn.queue_update',
  'btn.switch_version': 'btn.queue_switch_version',
  'btn.reinstall': 'btn.queue_reinstall',
}

// A newer build on the channel the printer follows is an update even from another list; any other
// pick is a switch.
function regularPrimaryKey(input: PrimaryInput): string {
  if (!input.installed) return 'btn.install'
  if (input.newerSameChannel) return 'btn.update'
  if (input.switching) return 'btn.switch_version'
  if (input.hasUpdate) return 'btn.update'

  return 'btn.reinstall'
}

export function footPrimaryKey(input: PrimaryInput): string {
  if (input.installQueued) return 'btn.remove_from_queue'
  const regularKey = regularPrimaryKey(input)
  if (!input.printActive) return regularKey

  return QUEUE_KEYS[regularKey] ?? regularKey
}
