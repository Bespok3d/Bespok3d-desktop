// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { TFunction } from '../../../i18n'
import { useI18n } from '../../../i18n/context'
import { Button } from '../../common/Button'
import { Explainer } from '../../common/content/Explainer'
import { IconDownload } from '../../../design-system/icons'
import type { InstallBlock } from './install-gate'
import type { UsePluginOpsResult } from '../../../hooks/pluginOps'

// A newer build on the channel the printer already follows is an update even from another list; any
// other pick is a switch.
function installLabel(t: TFunction, newerSameChannel: boolean, switching: boolean, hasUpdate: boolean): string {
  if (newerSameChannel) return t('btn.update')
  if (switching) return t('btn.switch_version')

  return hasUpdate ? t('btn.update') : t('btn.reinstall')
}

// The single "why is this blocked" surface: the 3-tier Explainer (plain brief + deeper detail), with
// an inline action that walks the user straight to the fix when the block is something they can act on.
function BlockNote({ block, onConfigure }: { block: InstallBlock; onConfigure: () => void }) {
  const { t } = useI18n()

  return (
    <div className="panel-foot-block">
      <Explainer brief={block.brief} detail={block.detail} />
      {block.action === 'configure' && (
        <Button variant="outline" size="sm" onClick={onConfigure}>{t('store.block.configure_action')}</Button>
      )}
    </div>
  )
}

export function PanelFoot({ ops, installed, systemPackage, hasUpdate, newerSameChannel, switching, canInstall, orphan, dependents, block, printActive, onInstall, onUninstall, onConfigure, onClose }: {
  ops: UsePluginOpsResult; installed: boolean; systemPackage: boolean; hasUpdate: boolean; newerSameChannel: boolean; switching: boolean; canInstall: boolean; orphan: boolean
  dependents: string[]; block: InstallBlock | null; printActive: boolean
  onInstall: () => void; onUninstall: () => void; onConfigure: () => void; onClose: () => void
}) {
  const { t } = useI18n()
  // On error the InstallErrorModal owns the whole surface (3-tier headline + technical details +
  // report + retry/close) and covers the panel, so the foot renders nothing.
  if (ops.phase === 'error') return null
  if (ops.phase === 'working') return (
    <div className="panel-foot">
      <Button variant="outline" disabled>{t('btn.close')}</Button>
    </div>
  )

  return (
    <div className="panel-foot">
      {block && <BlockNote block={block} onConfigure={onConfigure} />}
      {!block && installed && dependents.length > 0 && (
        <span className="panel-foot-note">{t('store.removes_dependents', { deps: dependents.join(', ') })}</span>
      )}
      <Button variant="outline" onClick={onClose}>{t('btn.close')}</Button>
      {/* One rule for what is on the printer, the same one the grid card reads, so the two can never
          disagree about the same package. The daemon and the jinni differ only in never offering to
          remove them: an enrolled printer with its daemon peeled off cannot be managed at all. */}
      {installed ? (
        <>
          {!systemPackage && (
            <Button variant="danger" disabled={printActive} onClick={onUninstall}>
              {t('btn.uninstall')}
            </Button>
          )}
          {!orphan && (
            <Button variant="primary" disabled={!canInstall} onClick={onInstall}>
              {installLabel(t, newerSameChannel, switching, hasUpdate)}
            </Button>
          )}
        </>
      ) : (
        <Button variant="primary" disabled={!canInstall} onClick={onInstall}>
          <IconDownload size={14} />
          {t('btn.install')}
        </Button>
      )}
    </div>
  )
}
