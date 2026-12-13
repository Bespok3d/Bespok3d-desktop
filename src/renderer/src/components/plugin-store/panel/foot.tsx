// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useI18n } from '../../../i18n/context'
import { IconDownload } from '../../../design-system/icons'
import type { UsePluginOpsResult } from '../../../hooks/pluginOps'
import type { InstallBlock } from './install-gate'
import { BlockNote, QueueNote } from './foot-notes'
import { footPrimaryKey } from './foot-primary'

interface PanelFootProps {
  ops: UsePluginOpsResult
  installed: boolean
  systemPackage: boolean
  hasUpdate: boolean
  newerSameChannel: boolean
  switching: boolean
  orphan: boolean
  dependents: string[]
  block: InstallBlock | null
  printActive: boolean
  installQueued: boolean
  onPrimary: () => void
  onUninstall: () => void
  onConfigure: () => void
  onClose: () => void
}

export function PanelFoot({ ops, installed, systemPackage, hasUpdate, newerSameChannel, switching, orphan, dependents, block, printActive, installQueued, onPrimary, onUninstall, onConfigure, onClose }: PanelFootProps) {
  const { t } = useI18n()
  // On error the InstallErrorModal owns the whole surface and covers the panel, so the foot renders nothing.
  if (ops.phase === 'error') return null
  if (ops.phase === 'working') return (
    <footer className="panel-foot">
      <span className="grow" />
      <button type="button" className="btn btn-ghost" disabled>{t('btn.close')}</button>
    </footer>
  )
  const printing = printActive || block?.reason === 'print_running'
  const blocked = block !== null && block.reason !== 'print_running'

  return (
    <footer className="panel-foot">
      <div className="panel-foot-notes">
        {installQueued && <QueueNote />}
        {!installQueued && block && <BlockNote block={block} onConfigure={onConfigure} />}
        {installed && dependents.length > 0 && <p className="ink-3 small">{t('panel.foot.removes_too', { names: dependents.join(', ') })}</p>}
      </div>
      <button type="button" className="btn btn-ghost" onClick={onClose}>{t('btn.close')}</button>
      {installed && !systemPackage && <button type="button" className="btn btn-danger" disabled={printing} onClick={onUninstall}>{t('btn.uninstall')}</button>}
      {!orphan && (
        <button type="button" className={installQueued ? 'btn btn-ghost' : 'btn btn-primary'} disabled={blocked && !installQueued} onClick={onPrimary}>
          {!installed && !installQueued && <IconDownload size={15} />}
          {t(footPrimaryKey({ installed, hasUpdate, switching, newerSameChannel, printActive: printing, installQueued }))}
        </button>
      )}
    </footer>
  )
}
