import type { PrinterRecord } from '../printers'
import type { MergedEntry } from '../registry/model'
import { withPrinterVars } from './printer-vars'
import { catalogVariantOrNone } from './catalog-variant'
import type { PluginUpdateSpec } from './update-batch'

// A dependency the batch worked out for itself has no request of its own, so it carries the settings
// the printer holds for it and the defaults it declares. Sent bare, a dependency refused for a missing
// value was refused the same way on every retry.
function addedDependencySpec(catalog: readonly MergedEntry[], pluginId: string, record: PrinterRecord): Promise<PluginUpdateSpec> {
  return withPrinterVars(record, { pluginId }, catalogVariantOrNone(catalog, pluginId))
}

export function specToSettle(
  catalog: readonly MergedEntry[],
  specById: Map<string, PluginUpdateSpec>,
  pluginId: string,
  record: PrinterRecord,
): Promise<PluginUpdateSpec> {
  const requested = specById.get(pluginId)

  return requested ? Promise.resolve(requested) : addedDependencySpec(catalog, pluginId, record)
}
