// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Plugin } from './types'
import type { PluginConfigField } from './plugin-config'
import { PRINTER_NAME_DEFAULT, printerNameDefault } from '../../../main/store/printer-name-default'

// A setting that asks for the printer's name starts from the name this computer gave the selected
// printer; the user can still change it. With no printer, or a printer without a usable name, the
// manifest's own default stays.
function fieldWithPrinterName(field: PluginConfigField, printerName: string | undefined): PluginConfigField {
  if (field.defaultFrom !== PRINTER_NAME_DEFAULT || !printerName) return field
  const named = printerNameDefault(field, printerName)
  if (named === '') return field

  return { ...field, default: named }
}

export function pluginWithPrinterName(plugin: Plugin, printerName: string | undefined): Plugin {
  if (!plugin.config) return plugin

  return { ...plugin, config: plugin.config.map((field) => fieldWithPrinterName(field, printerName)) }
}

export function pluginsWithPrinterName(plugins: Plugin[], printerName: string | undefined): Plugin[] {
  return plugins.map((plugin) => pluginWithPrinterName(plugin, printerName))
}
