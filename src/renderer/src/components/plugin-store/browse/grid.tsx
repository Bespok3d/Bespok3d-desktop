// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react'
import { useI18n } from '../../../i18n/context'
import type { Plugin } from '../../../data/types'
import { BUNDLED_CATEGORIES } from '../../../data/catalog/bundled'
import { IconBox, IconChip } from '../../../design-system/icons'
import { SectionHead } from './SectionHead'
import { StoreCard } from './card/StoreCard'
import type { StoreCardContext } from './card/card-context'
import { categoryIcon, categoryClass } from '../PluginCategoryIcon'
import { useGridFlip } from './useGridFlip'
import { matchesPlugin, sortPlugins } from './filters'
import type { MatchOpts, SortKey, SortDir } from './filters'

export type { StoreCardContext, CardSelection } from './card/card-context'

export type Density = 'compact' | 'comfortable' | 'spacious'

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
        <StoreCard key={plugin.id} plugin={plugin} ctx={ctx} layout={layout} showCategory={showCategory} onOpen={() => onOpen(plugin)} />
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
  const CatIcon = categoryIcon(catId)
  const iconClass = categoryClass(catId)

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
