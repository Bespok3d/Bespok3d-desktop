// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
export type PluginVars = Record<string, string>

// An app that never configured a plugin (a second computer, a cleared profile) holds none of its
// settings, and the printer refuses a required setting that arrives empty. The printer keeps the values
// it was last given, so those fill the gaps; a value this app holds is the user's latest word and wins.
// A setting neither holds takes the manifest's default.
export function varsToSend(appVars: PluginVars | undefined, printerVars: PluginVars, defaults: PluginVars): PluginVars {
  return { ...defaults, ...printerVars, ...(appVars ?? {}) }
}
