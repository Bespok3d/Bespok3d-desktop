// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PrinterRecord } from '../printers'
import type { MergedEntry } from '../registry/model'
import { fetchPluginConfig } from '../daemon-client/client'
import { DAEMON_QUERY_TIMEOUT_MS } from '../daemon-client/status'
import { declaredDefaults } from './declared-defaults'
import { varsToSend, type PluginVars } from './vars-to-send'
import { printerSettingsUnreadMessage } from './settings-unread'
import { errorMessage } from '../error-message'

interface PluginRequest {
  pluginId: string
  vars?: PluginVars
}

function settingsUnread(pluginId: string, failure: unknown): never {
  throw new Error(printerSettingsUnreadMessage(pluginId, errorMessage(failure)), { cause: failure })
}

// The printer fills every setting a plugin arrives without with the manifest's default, so a plugin sent
// without the values the printer keeps would replace the user's saved settings. A printer that will not
// say what it keeps stops the plugin here, where the user sees why, instead.
async function printerVarsOf(record: PrinterRecord, pluginId: string): Promise<PluginVars> {
  return fetchPluginConfig(record, pluginId, DAEMON_QUERY_TIMEOUT_MS).then(
    (saved) => saved ?? {},
    (failure: unknown) => settingsUnread(pluginId, failure),
  )
}

// The entry is the one whose package goes to the printer, so the defaults are that build's own.
export async function withPrinterVars<Request extends PluginRequest>(record: PrinterRecord, request: Request, entry: MergedEntry): Promise<Request> {
  const printerVars = await printerVarsOf(record, request.pluginId)
  const defaults = declaredDefaults(entry, record.nick)

  return { ...request, vars: varsToSend(request.vars, printerVars, defaults) }
}
