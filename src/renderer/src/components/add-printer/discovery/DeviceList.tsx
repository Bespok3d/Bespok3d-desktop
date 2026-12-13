// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { looksLikePrinter } from '../../../data/printerDiscovery'
import type { NetworkDevice } from '../../../data/printerDiscovery'
import { useI18n } from '../../../i18n/context'
import { DiscoveryCloudHint } from './DiscoveryCloudHint'
import { Button } from '../../common/Button'
import { DeviceRow } from './DeviceRow'
import { useDiscoveryList } from './useDiscoveryList'
import '../add-printer.css'

interface DeviceListProps {
  adapters: AdapterInfo[]
  discovered: NetworkDevice[]
  scanning: boolean
  isAlreadyAdded: (device: NetworkDevice) => boolean
  onPick: (device: NetworkDevice) => void
}

export function DeviceList({ adapters, discovered, scanning, isAlreadyAdded, onPick }: DeviceListProps) {
  const { t } = useI18n()
  const { showAll, setShowAll, visible, hiddenN, total } = useDiscoveryList(discovered, adapters)

  if (visible.length === 0 && !scanning) {
    return (
      <>
        <div className="ap-empty">{t('add.no_printers')}</div>
        <DiscoveryCloudHint />
        {hiddenN > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowAll(true)}
            className="ap-show-more"
          >
            {t('add.show_all_devices', { total, hidden: hiddenN })}
          </Button>
        )}
      </>
    )
  }

  return (
    <>
      <div className="ap-list">
        {visible.map((device) => (
          <DeviceRow
            key={device.host}
            device={device}
            isPrinter={looksLikePrinter(device, adapters)}
            added={isAlreadyAdded(device)}
            onPick={() => onPick(device)}
          />
        ))}
      </div>
      {(hiddenN > 0 || showAll) && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setShowAll((prev) => !prev)}
          className="ap-show-more"
        >
          {showAll
            ? t('add.show_printers_only')
            : t('add.show_all_devices', { total, hidden: hiddenN })}
        </Button>
      )}
    </>
  )
}
