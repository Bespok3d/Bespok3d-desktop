// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Claiming a port reconfigures the web UIs it moves, and the printer can refuse each of those OTHER
// plugins for a setting with no value. The Config tab shows the failure as its own Apply's, so the
// message must carry every moved plugin's name and its labels: the tab's own fields would name the
// wrong plugin. It travels as a marked message because the tab only ever receives the failure as a
// string.
import type { Plugin } from '../types'
import { settingLabels } from '../plugin-config'
import { errorMessage } from '../../utils/errorMessage'
import { isRecord } from '../../../../main/is-record'
import { missingSettings } from '../../../../main/store/missing-setting'

const DISPLACED_MISSING_SETTING_PREFIX = 'DISPLACED_MISSING_SETTING: '

export interface DisplacedMissingSetting {
  pluginTitle: string
  settings: string
}

// A moved plugin's failed reconfigure read as a missing-setting refusal naming that plugin and its
// settings. Null for any other failure.
export function displacedRefusal(displacedPlugin: Plugin, failure: unknown): DisplacedMissingSetting | null {
  const settingNames = missingSettings(errorMessage(failure))
  if (!settingNames) return null

  return { pluginTitle: displacedPlugin.title, settings: settingLabels(displacedPlugin.config, settingNames) }
}

// What the moves of one port claim fail with: every refused plugin together, so the user fills them
// all in one go; else the first other failure; null when every move landed.
export function displacedMovesFailure(moves: PromiseSettledResult<DisplacedMissingSetting | null>[]): unknown {
  const refusals = moves.flatMap((move) => (move.status === 'fulfilled' && move.value ? [move.value] : []))
  if (refusals.length > 0) return new Error(`${DISPLACED_MISSING_SETTING_PREFIX}${JSON.stringify(refusals)}`)
  const otherFailure = moves.find((move) => move.status === 'rejected')

  return otherFailure ? otherFailure.reason : null
}

// Every refused moved plugin and its settings, read back from a failure message. Null for any other failure.
export function displacedMissingSettings(message: string): DisplacedMissingSetting[] | null {
  if (!message.startsWith(DISPLACED_MISSING_SETTING_PREFIX)) return null
  const parsed = parsedPayload(message.slice(DISPLACED_MISSING_SETTING_PREFIX.length))

  return Array.isArray(parsed) && parsed.length > 0 && parsed.every(isDisplacedMissingSetting) ? parsed : null
}

function isDisplacedMissingSetting(parsed: unknown): parsed is DisplacedMissingSetting {
  return isRecord(parsed) && typeof parsed.pluginTitle === 'string' && typeof parsed.settings === 'string'
}

function parsedPayload(encoded: string): unknown {
  try {
    return JSON.parse(encoded)
  } catch {
    return null
  }
}
