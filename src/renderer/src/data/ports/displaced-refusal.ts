// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Claiming a port reconfigures the web UI it moves, and the printer can refuse that OTHER plugin for
// a setting with no value. The Config tab shows the failure as its own Apply's, so the message must
// carry the moved plugin's name and its labels: the tab's own fields would name the wrong plugin. It
// travels as a marked message because the tab only ever receives the failure as a string.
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

// What a moved plugin's failed reconfigure is rethrown as: a missing-setting refusal names that
// plugin and its settings; any other failure passes through as it came.
export function displacedPluginFailure(displacedPlugin: Plugin, failure: unknown): unknown {
  const settingNames = missingSettings(errorMessage(failure))
  if (!settingNames) return failure
  const refusal = { pluginTitle: displacedPlugin.title, settings: settingLabels(displacedPlugin.config, settingNames) }

  return new Error(`${DISPLACED_MISSING_SETTING_PREFIX}${JSON.stringify(refusal)}`)
}

// The moved plugin and its settings, read back from a failure message. Null for any other failure.
export function displacedMissingSetting(message: string): DisplacedMissingSetting | null {
  if (!message.startsWith(DISPLACED_MISSING_SETTING_PREFIX)) return null
  const parsed = parsedPayload(message.slice(DISPLACED_MISSING_SETTING_PREFIX.length))

  return isDisplacedMissingSetting(parsed) ? parsed : null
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
