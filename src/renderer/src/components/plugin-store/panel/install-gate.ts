// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { TFunction } from '../../../i18n'
import type { PortProblem } from '../../../data/ports'
import { blockedActionsSummary } from '../../../utils/blocked-actions'

// Why the Install button is disabled, in the 3-tier shape the rest of the app uses: a plain-language
// brief, a deeper detail, and an optional in-place action that takes the user to the fix. Exactly one
// reason is reported (highest-priority first) so the user is never left guessing at a dark button.
// The kind of refusal, which picks the one-line wording in the panel foot. no_printer has no line of
// its own there: the brief says it.
export type InstallBlockReason = 'print_running' | 'no_printer' | 'daemon_old' | 'conflict' | 'settings_missing' | 'port_taken' | 'address_wrong'

export interface InstallBlock {
  reason: InstallBlockReason
  brief: string
  detail: string
  action?: 'configure'
}

// The two versions in play when this printer's daemon is older than the plugin demands. Present only
// when both numbers are known: a daemon that did not report its version is not a refusal, it is a
// question the app could not ask, and the panel warns about that instead of blocking on it.
export interface UnmetDaemonFloor {
  required: string
  running: string
}

export interface InstallBlockInput {
  printerId?: string
  configReady: boolean
  missingFields: string[]
  portProblem?: PortProblem | null
  addressError?: string | null
  conflicts: string[]
  printActive: boolean
  blockedActions: string[]
  daemonFloorUnmet?: UnmetDaemonFloor | null
}

// The deeper line under an address error. A port typed beside a host still reads as a host, so it
// gets its own words instead of the generic "cannot be read as a host".
const ADDRESS_ERROR_DETAIL: Record<string, string> = {
  'store.address_port_has_own_setting': 'store.block.address_port.detail',
}

export function installBlockReason(t: TFunction, input: InstallBlockInput): InstallBlock | null {
  if (input.printActive) {
    const services = blockedActionsSummary(t, input.blockedActions)

    return { brief: t('store.block.print.brief'), detail: t('store.block.print.detail', { services }), reason: 'print_running' }
  }
  if (!input.printerId) {
    return { brief: t('store.block.no_printer.brief'), detail: t('store.block.no_printer.detail'), reason: 'no_printer' }
  }
  if (input.daemonFloorUnmet) {
    const versions = { ...input.daemonFloorUnmet }

    return { brief: t('store.block.daemon_too_old.brief', versions), detail: t('store.block.daemon_too_old.detail', versions), reason: 'daemon_old' }
  }
  if (input.conflicts.length > 0) {
    const plugins = input.conflicts.join(', ')

    return { brief: t('store.block.conflicts.brief', { plugins }), detail: t('store.block.conflicts.detail', { plugins }), reason: 'conflict' }
  }
  if (!input.configReady) {
    const fields = input.missingFields.join(', ')

    return { brief: t('store.block.config.brief'), detail: t('store.block.config.detail', { fields }), action: 'configure', reason: 'settings_missing' }
  }
  if (input.portProblem) {
    return { brief: t(input.portProblem.key, input.portProblem.params), detail: t('store.block.port.detail'), reason: 'port_taken' }
  }
  if (input.addressError) {
    const detail = ADDRESS_ERROR_DETAIL[input.addressError] ?? 'store.block.address.detail'

    return { brief: t(input.addressError), detail: t(detail), action: 'configure', reason: 'address_wrong' }
  }

  return null
}
