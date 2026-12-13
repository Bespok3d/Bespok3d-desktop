// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { compareSemanticVersions } from '@bespok3d/contract'
import { useI18n } from '../../../../i18n/context'
import { Button } from '../../../common/Button'
import { updateStepLabel, versionLabel } from '../../../../utils/version'
import { IconAlert, IconCheck, IconDownload, IconSliders } from '../../../../design-system/icons'
import { CardProgress } from './CardProgress'
import { cardMode } from './cardMode'
import type { CardOps, CardState } from './types'

interface CardFootProps extends Pick<CardState, 'installed' | 'hasUpdate' | 'displayVersion' | 'displaySwVersion' | 'installedVersion'> {
  selecting: boolean
  ops?: CardOps
  uploadPercent?: number
  awaitingSettings?: boolean
  justInstalled?: boolean
  onOpen: () => void
  onInstall?: () => void
  onUpdate?: () => void
  onShowError?: () => void
}

type ClickEvent = { stopPropagation: () => void }

// A rebuild under the same version is still offered, but an arrow to the same or a lower version would
// read as nothing or a step back.
function VersionText({ hasUpdate, installedVersion, displayVersion, displaySwVersion }: Pick<CardFootProps, 'hasUpdate' | 'installedVersion' | 'displayVersion' | 'displaySwVersion'>) {
  const { t } = useI18n()
  const steps = hasUpdate && installedVersion && compareSemanticVersions(installedVersion, displayVersion) < 0
  const text = steps ? updateStepLabel(installedVersion, displayVersion) : versionLabel(t, displayVersion, displaySwVersion)

  return <span className="mono card-foot-version">{text}</span>
}

function FootAction({ installed, hasUpdate, onOpen, onInstall, onUpdate }: Pick<CardFootProps, 'installed' | 'hasUpdate' | 'onOpen' | 'onInstall' | 'onUpdate'>) {
  const { t } = useI18n()
  function stop(action?: () => void) {
    return (event: ClickEvent) => {
      event.stopPropagation()
      action?.()
    }
  }
  if (hasUpdate) return <Button variant="primary" size="sm" onClick={stop(onUpdate)}>{t('btn.update')}</Button>
  if (installed) return <Button variant="ghost" size="sm" onClick={stop(onOpen)}>{t('btn.manage')}</Button>

  return <Button variant="primary" size="sm" onClick={stop(onInstall)}><IconDownload size={14} />{t('btn.install')}</Button>
}

export function CardFoot(props: CardFootProps) {
  const { t } = useI18n()
  const { ops, uploadPercent, awaitingSettings, justInstalled, selecting, onShowError } = props
  const mode = cardMode({ phase: ops?.phase ?? 'idle', awaitingSettings, justInstalled })
  if (mode === 'working') return <CardProgress stepLabel={ops?.stepLabel ?? ''} percent={uploadPercent} />
  if (mode === 'settings') return <div className="card-foot card-note" data-tone="info"><IconSliders size={14} />{t('store.card.waiting_settings')}</div>
  if (mode === 'error') {
    return (
      <div className="card-foot card-note" data-tone="err">
        <IconAlert size={14} />
        <span className="card-note-text">{t('store.card.failed')}</span>
        <Button variant="ghost" size="sm" onClick={(event) => { event.stopPropagation(); onShowError?.() }}>{t('btn.details')}</Button>
      </div>
    )
  }
  if (mode === 'done') return <div className="card-foot card-note" data-tone="ok"><IconCheck size={14} />{t('store.card.just_installed', { version: props.displayVersion })}</div>

  return (
    <div className="card-foot">
      <VersionText {...props} />
      {!selecting && <FootAction {...props} />}
    </div>
  )
}
