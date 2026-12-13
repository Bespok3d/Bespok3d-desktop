// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PrinterRecord } from '../printers'
import type { MergedEntry } from '../registry/model'
import { withPrinterVars } from './printer-vars'
import { findCatalogVariant } from './catalog-archive'
import type { PluginUpdateSpec } from './update-batch'

// Every plugin the batch sends carries the settings the printer holds for it and the defaults its own
// build declares: the printer fills a missing setting with the default, so a plugin sent without them
// would lose the owner's saved values. A dependency the batch worked out for itself has no request of
// its own, so it starts bare and comes from the catalog winner. A plugin no list carries is refused for
// that before the printer is asked anything, so the user hears the real reason.
export async function specToSettle(
  catalog: readonly MergedEntry[],
  specById: Map<string, PluginUpdateSpec>,
  pluginId: string,
  record: PrinterRecord,
): Promise<PluginUpdateSpec> {
  const spec = specById.get(pluginId) ?? { pluginId }
  const entry = findCatalogVariant(catalog, pluginId, spec.sourceUrl, spec.channel)

  return withPrinterVars(record, spec, entry)
}
