// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { HOSTNAME_TYPE, hostnameLabel } from './hostname-label'

// The word a manifest writes as a setting's `defaultFrom` so the setting starts from the name this
// computer gave the printer. Main and the store forms read the same spelling from here.
export const PRINTER_NAME_DEFAULT = 'printer-name'

// Main reads manifests as untyped records and the store forms as typed fields; both carry these keys.
export interface PrinterNameField {
  type?: unknown
  defaultSuffix?: unknown
}

function suffixOf(field: PrinterNameField): string {
  return typeof field.defaultSuffix === 'string' ? field.defaultSuffix : ''
}

function inFieldForm(field: PrinterNameField, value: string): string {
  return field.type === HOSTNAME_TYPE ? hostnameLabel(value) : value
}

// A name with nothing usable in the field's form gives '' so the manifest's own default stays,
// rather than a default made of the suffix alone.
export function printerNameDefault(field: PrinterNameField, printerName: string): string {
  if (inFieldForm(field, printerName) === '') return ''

  return inFieldForm(field, `${printerName}${suffixOf(field)}`)
}
