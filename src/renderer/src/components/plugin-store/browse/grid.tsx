// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ComponentType, ReactNode } from 'react'
import { useI18n } from '../../../i18n/context'
import type { Plugin, PluginSource, ReleaseChannel } from '../../../data/types'
import { effectiveVariant, type CeilingResolver } from '../../../data/channels'
import { hasUpdate, installedFromRecords, updateVariant } from '../../../data/channels/updates'
import type { InstalledOnPrinter } from '../../../data/channels/updates'
import { BUNDLED_CATEGORIES } from '../../../data/catalog/bundled'
import { IconBox, IconChip } from '../../../design-system/icons'
import type { IconProps } from '../../../design-system/icons'
import { SectionHead } from './SectionHead'
import { PluginCard, CAT_ICONS, CAT_CLASS } from './PluginCard'
import { useGridFlip } from './useGridFlip'
import { matchesPlugin, sortPlugins } from './filters'
import type { MatchOpts, SortKey, SortDir } from './filters'

export type Density = 'compact' | 'comfortable' | 'spacious'

// Everything a card needs that is not the plugin itself: the installed sets, the per-plugin channel
// ceiling, and the disabled channels. Threaded as one object so the grid wrappers do not each carry a
// growing prop list. cardProps derives the display version/channel + update flag from it.
export interface StoreCardContext {
  installedIds: string[]
  installedVersions: Record<string, string>
  installedSources: Record<string, string>
  // The build each installed copy came from, as the daemon names it; absent from an older daemon.
  installedFingerprints?: Record<string, string>
  installedChannels: Record<string, ReleaseChannel>
  deactivatedIds: string[]
  ceilingFor: CeilingResolver
  disabledChannels: ReleaseChannel[]
  selection?: CardSelection
}

// The active multi-select pick (install OR uninstall mode): which cards can be picked, which are
// picked, and how to toggle one. Absent (undefined) when the store is in normal browse mode.
export interface CardSelection {
  selectedIds: string[]
  selectableIds: string[]
  onToggle: (pluginId: string) => void
}

function cardSelectProps(plugin: Plugin, selection: CardSelection | undefined) {
  if (!selection) return { selecting: false }

  return {
    selecting: true,
    selectable: selection.selectableIds.includes(plugin.id),
    selected: selection.selectedIds.includes(plugin.id),
    onToggleSelect: () => selection.onToggle(plugin.id),
  }
}

// What the card says this plugin is at. An installed copy is read at its own source, so a card for a
// locally packed build shows that build and not the published one it is never going to be updated to.
function cardVariant(plugin: Plugin, ctx: StoreCardContext, installed: InstalledOnPrinter): PluginSource | undefined {
  const winner = effectiveVariant(plugin, ctx.ceilingFor(plugin.id), ctx.disabledChannels)
  if (!installed.versions[plugin.id]) return winner

  return updateVariant(plugin, installed) ?? winner
}

function cardProps(plugin: Plugin, ctx: StoreCardContext) {
  const installed = installedFromRecords(ctx.installedVersions, ctx.installedSources, ctx.ceilingFor, ctx.disabledChannels, ctx.installedFingerprints)
  const variant = cardVariant(plugin, ctx, installed)
  const installedSourceUrl = ctx.installedSources[plugin.id]
  const installedVariant = plugin.sources.find((source) => source.registryUrl === installedSourceUrl)
  const displayVersion = variant?.version ?? plugin.version
  const displaySwVersion = variant?.swVersion ?? plugin.swVersion

  return {
    installed: ctx.installedIds.includes(plugin.id),
    deactivated: ctx.deactivatedIds.includes(plugin.id),
    hasUpdate: hasUpdate(plugin, installed),
    displayVersion,
    displaySwVersion,
    installedVersion: ctx.installedVersions[plugin.id],
    displaySource: variant?.label,
    installedSourceLabel: installedVariant?.label,
    displayTrust: variant?.trust ?? plugin.trust,
    displayChannel: variant?.channel ?? plugin.channel,
    installedChannel: ctx.installedChannels[plugin.id],
    ...cardSelectProps(plugin, ctx.selection),
  }
}

// What any list of plugin cards needs: the plugins, the shared card context, and how they are laid out.
interface PluginListProps {
  plugins: Plugin[]
  ctx: StoreCardContext
  layout: 'grid' | 'list'
  showCategory: boolean
  density?: Density
  onOpen: (plugin: Plugin) => void
}

function PluginGrid({ plugins, ctx, layout, showCategory, density, onOpen }: PluginListProps) {
  const gridRef = useGridFlip(plugins.map((plugin) => plugin.id).join(','))

  return (
    <div ref={gridRef} className="plugin-grid" data-layout={layout} data-density={density ?? 'comfortable'}>
      {plugins.map((plugin) => (
        <PluginCard key={plugin.id} plugin={plugin} {...cardProps(plugin, ctx)} layout={layout} showCategory={showCategory} onOpen={() => onOpen(plugin)} />
      ))}
    </div>
  )
}

function CategorySection({ catId, plugins, ctx, layout, density, onOpen }: {
  catId: string; plugins: Plugin[]; ctx: StoreCardContext
  layout: 'grid' | 'list'; density?: Density; onOpen: (plugin: Plugin) => void
}) {
  const { t } = useI18n()
  if (plugins.length === 0) return null
  const CatIcon: ComponentType<IconProps> = CAT_ICONS[catId] ?? IconChip
  const iconClass = CAT_CLASS[catId] ?? 'mac'

  return (
    <section className="category">
      <SectionHead icon={<CatIcon size={16} />} iconClass={iconClass} title={t(`cat.${catId}`)} count={plugins.length} sub={t(`cat.${catId}.sub`)} />
      <PluginGrid plugins={plugins} ctx={ctx} layout={layout} showCategory={false} density={density} onOpen={onOpen} />
    </section>
  )
}

// The flat (ungrouped) list of every plugin matching the search and filters. It carries the same head
// as the collections shelf above it, so the two lists read as peers instead of one running into the other.
function PluginShelf({ plugins, ctx, layout, showCategory, density, onOpen }: PluginListProps) {
  const { t } = useI18n()

  return (
    <section className="category">
      <SectionHead icon={<IconBox size={16} />} title={t('store.plugins.section_title')} count={plugins.length} sub={t('store.plugins.section_sub')} />
      <PluginGrid plugins={plugins} ctx={ctx} layout={layout} showCategory={showCategory} density={density} onOpen={onOpen} />
    </section>
  )
}

// Orphans (installed, no catalog source) have no real category, so in the grouped view they get their
// own trailing section rather than vanishing. Hidden when none match the current filters.
function OrphanSection({ orphans, ctx, layout, density, onOpen }: {
  orphans: Plugin[]; ctx: StoreCardContext
  layout: 'grid' | 'list'; density?: Density; onOpen: (plugin: Plugin) => void
}) {
  const { t } = useI18n()
  if (orphans.length === 0) return null

  return (
    <section className="category">
      <SectionHead icon={<IconChip size={16} />} iconClass="mac" title={t('store.orphan.title')} count={orphans.length} sub={t('store.orphan.section_sub')} />
      <PluginGrid plugins={orphans} ctx={ctx} layout={layout} showCategory={false} density={density} onOpen={onOpen} />
    </section>
  )
}

// The store body: a flat grid (search/category-filtered) or the grouped category sections plus a
// trailing orphan section. Extracted to keep PluginStore under the function-length limit.
export function StoreMain({ showFlat, flatPlugins, displayPlugins, orphans, matchOpts, ctx, layout, sortKey, sortDir, showCategory, density, collectionShelf, onOpen }: {
  showFlat: boolean; flatPlugins: Plugin[]; displayPlugins: Plugin[]; orphans: Plugin[]; matchOpts: MatchOpts
  ctx: StoreCardContext; layout: 'grid' | 'list'
  sortKey: SortKey; sortDir: SortDir; showCategory: boolean
  density?: Density; collectionShelf?: ReactNode; onOpen: (plugin: Plugin) => void
}) {
  if (showFlat) return (
    <div className="main">
      {collectionShelf}
      <PluginShelf plugins={flatPlugins} ctx={ctx} layout={layout} showCategory={showCategory} density={density} onOpen={onOpen} />
    </div>
  )

  return (
    <div className="main">
      {collectionShelf}
      {BUNDLED_CATEGORIES.map((category) => (
        <CategorySection
          key={category.id} catId={category.id}
          plugins={sortPlugins(displayPlugins.filter((plugin) => plugin.category === category.id && matchesPlugin(plugin, matchOpts)), sortKey, sortDir)}
          ctx={ctx} layout={layout} density={density} onOpen={onOpen}
        />
      ))}
      <OrphanSection orphans={orphans.filter((plugin) => matchesPlugin(plugin, matchOpts))} ctx={ctx} layout={layout} density={density} onOpen={onOpen} />
    </div>
  )
}
