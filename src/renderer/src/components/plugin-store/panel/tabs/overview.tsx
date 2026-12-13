// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Plugin } from '../../../../data/types'
import { useI18n } from '../../../../i18n/context'
import { Explainer } from '../../../common/content/Explainer'
import { Markdown } from '../../../common/content/Markdown'
import { isOrphan } from '../derive'
import { AutoUpdateRow } from './auto-update-row'

interface PanelBodyProps {
  plugin: Plugin
  missingDeps: string[]
  installed: boolean
  autoUpdate?: boolean
  onAutoUpdateChange?: (on: boolean) => void
}

export function PanelBody({ plugin, missingDeps, installed, autoUpdate, onAutoUpdateChange }: PanelBodyProps) {
  const { t } = useI18n()

  return (
    <div className="panel-section-stack">
      {isOrphan(plugin) && (
        <Explainer brief={t('store.orphan.title')} detail={t('store.orphan.detail')} />
      )}
      {installed && onAutoUpdateChange && <AutoUpdateRow on={autoUpdate === true} onChange={onAutoUpdateChange} />}
      {plugin.description && (
        <section className="panel-section">
          <h4 className="panel-section-title">{t('panel.about')}</h4>
          <div className="prose"><Markdown source={plugin.description} /></div>
        </section>
      )}
      {plugin.deps.length > 0 && (
        <section className="panel-section">
          <h4 className="panel-section-title">{t('panel.depends_on')}</h4>
          <ul className="chip-list">{plugin.deps.map((dep) => <li key={dep} className="cat-chip">{dep}</li>)}</ul>
          {!installed && missingDeps.length > 0 && <p className="ink-3 small">{t('store.deps_autoinstall', { deps: missingDeps.join(', ') })}</p>}
        </section>
      )}
      {plugin.endpoints && plugin.endpoints.length > 0 && (
        <section className="panel-section">
          <h4 className="panel-section-title">{t('panel.addresses')}</h4>
          <ul className="plain-list">{plugin.endpoints.map((endpoint) => <li key={endpoint.path}><span className="mono">{endpoint.path}</span> <span className="ink-3">{endpoint.label}</span></li>)}</ul>
        </section>
      )}
      {plugin.macros && plugin.macros.length > 0 && (
        <section className="panel-section">
          <h4 className="panel-section-title">{t('panel.macros')}</h4>
          <ul className="plain-list">{plugin.macros.map((macro) => <li key={macro.name}><span className="code-chip mono">{macro.params ? `${macro.name} ${macro.params}` : macro.name}</span> <span className="ink-3">{macro.description}</span></li>)}</ul>
        </section>
      )}
    </div>
  )
}
