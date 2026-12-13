// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReleaseChannel } from '../../../../data/types'
import { useI18n } from '../../../../i18n/context'
import { IconChip } from '../../../../design-system/icons'
import { ChannelMark } from '../../../common/badges/ChannelMark'
import { StatusPill } from '../../../common/badges/StatusPill'
import { displayVersion } from './rows'

// What is on the printer when no list offers that exact build any more. Read only: the user can
// uninstall it or switch to a version below. The chip sits where the other rows have their radio.
export function OnPrinterRow({ version, channel, sourceLabel }: { version: string; channel?: ReleaseChannel; sourceLabel?: string }) {
  const { t } = useI18n()

  return (
    <div className="source-row on-printer">
      <IconChip size={16} aria-hidden="true" />
      {channel && <ChannelMark channel={channel} />}
      <span className="source-main">
        <span className="source-line">
          <span className="source-version">v{displayVersion(version)}</span>
          <StatusPill status="installed" />
        </span>
        <span className="source-sub">
          <span>{t('panel.versions.on_printer')}</span>
          {sourceLabel && <span>{t('store.installed_from_source', { source: sourceLabel })}</span>}
        </span>
      </span>
    </div>
  )
}
