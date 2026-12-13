// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { NetworkDevice } from '../../../data/printerDiscovery'
import { looksLikePrinter } from '../../../data/printerDiscovery'
import { IconRefresh, IconCheck } from '../../../design-system/icons'
import { useI18n } from '../../../i18n/context'
import { Button } from '../../common/Button'
import { DeviceList } from './DeviceList'
import { PickedDeviceView } from './PickedDeviceView'
import '../add-printer.css'

export interface ScanBodyProps {
  // Null until the app has read them.
  adapters: AdapterInfo[]
  scanning: boolean
  discovered: NetworkDevice[]
  picked: NetworkDevice | null
  nick: string
  adapterId: string
  isAlreadyAdded: (device: NetworkDevice) => boolean
  onRescan: () => void
  onPick: (device: NetworkDevice | null) => void
  onNickChange: (value: string) => void
  onAdapterChange: (value: string) => void
}

export function ScanBody({
  adapters,
  scanning,
  discovered,
  picked,
  nick,
  adapterId,
  isAlreadyAdded,
  onRescan,
  onPick,
  onNickChange,
  onAdapterChange,
}: ScanBodyProps) {
  const { t } = useI18n()
  const printerCount = discovered.filter((device) => looksLikePrinter(device, adapters)).length

  return (
    <div className="ap-body">
      <div className="ap-scan-row">
        <div className="ap-scan-status">
          {scanning ? (
            <>
              <IconRefresh size={12} />
              <span>{t('add.scanning')}</span>
            </>
          ) : (
            <>
              <IconCheck size={12} className="u-ok" />
              <span>{t('add.scan_complete')}</span>
            </>
          )}
          <span className="mono">{t('add.found_count', { count: printerCount })}</span>
        </div>
        <Button variant="ghost" size="sm" onClick={onRescan}>
          <IconRefresh size={12} /> {t('header.rescan')}
        </Button>
      </div>

      {picked ? (
        <PickedDeviceView
          adapters={adapters}
          picked={picked}
          nick={nick}
          adapterId={adapterId}
          onPick={onPick}
          onNickChange={onNickChange}
          onAdapterChange={onAdapterChange}
        />
      ) : (
        <DeviceList
          adapters={adapters}
          discovered={discovered}
          scanning={scanning}
          isAlreadyAdded={isAlreadyAdded}
          onPick={onPick}
        />
      )}
    </div>
  )
}
