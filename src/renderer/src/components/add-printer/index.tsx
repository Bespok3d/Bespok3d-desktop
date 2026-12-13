// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Printer } from '../../data/types'
import type { NetworkDevice } from '../../data/printerDiscovery'
import { useI18n } from '../../i18n/context'
import { Modal } from '../common/overlay/Modal'
import { Button } from '../common/Button'
import { TabBar } from './TabBar'
import type { Tab } from './TabBar'
import { useFreshAdapterListRead } from '../../hooks/adapters'
import { AdapterListGate } from './AdapterListGate'
import { ScanBody } from './discovery/ScanBody'
import { ManualBody } from './ManualBody'
import { useAddPrinterForm } from './useAddPrinterForm'
import './add-printer.css'

interface AddPrinterProps {
  initialTab: Tab
  initialPickedId?: string
  discovered: NetworkDevice[]
  existingPrinters: Printer[]
  onAdd: (printer: Printer) => void
  onClose: () => void
}

// The foot stays while the adapter list loads, so the window does not change size when the list lands.
function AddPrinterFoot({ canAdd, onClose, onAdd }: { canAdd: boolean; onClose: () => void; onAdd?: () => void }) {
  const { t } = useI18n()

  return (
    <div className="modal-foot">
      <Button variant="ghost" onClick={onClose}>{t('btn.cancel')}</Button>
      <Button variant="primary" disabled={!canAdd} onClick={onAdd}>{t('add.submit')}</Button>
    </div>
  )
}

function CustomCredentialsCheckbox({ checked, onChange }: { checked: boolean; onChange: (value: boolean) => void }) {
  const { t } = useI18n()

  return (
    <div className="ap-body ap-body-tight">
      <label className="ap-custom-ssh">
        <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
        <span>
          <span className="ap-custom-ssh-label">{t('add.custom_ssh')}</span>
          <span className="ap-custom-ssh-hint">{t('add.custom_ssh_hint')}</span>
        </span>
      </label>
    </div>
  )
}

// The form opens once the adapter list is in: the adapters this build registered, straight from the
// main process, so the picker can never offer one that is not there to enroll with.
export function AddPrinter(props: AddPrinterProps) {
  const { t } = useI18n()
  const adapterListRead = useFreshAdapterListRead()

  return (
    <Modal onClose={props.onClose} className="add-printer">
      <div className="modal-head">
        <h2>{t('header.add_printer')}</h2>
        <p>{t('add.subtitle')}</p>
      </div>

      <AdapterListGate read={adapterListRead}>
        {(adapters) => <AddPrinterForm {...props} adapters={adapters} />}
      </AdapterListGate>

      {!adapterListRead.adapters && <AddPrinterFoot canAdd={false} onClose={props.onClose} />}
    </Modal>
  )
}

function AddPrinterForm({
  initialTab,
  initialPickedId,
  discovered,
  existingPrinters,
  onAdd,
  onClose,
  adapters,
}: AddPrinterProps & { adapters: AdapterInfo[] }) {
  const form = useAddPrinterForm(initialTab, initialPickedId, discovered, adapters)

  function isAlreadyAdded(device: NetworkDevice) {
    return existingPrinters.some((existing) => existing.ip === device.ip)
  }

  const available = discovered.filter((device) => !isAlreadyAdded(device))
  const showConfigure = form.tab === 'manual' || form.picked !== null

  function handleAdd() {
    if (!form.canAdd) return
    onAdd(form.buildEntry())
  }

  return (
    <>
      <TabBar tab={form.tab} count={available.length} onSwitch={form.switchTab} />

      {form.tab === 'scan' && (
        <ScanBody
          adapters={adapters}
          scanning={form.scanning}
          discovered={discovered}
          picked={form.picked}
          nick={form.nick}
          adapterId={form.adapterId}
          isAlreadyAdded={isAlreadyAdded}
          onRescan={form.onRescan}
          onPick={form.setPicked}
          onNickChange={form.setNick}
          onAdapterChange={form.setAdapterId}
        />
      )}

      {form.tab === 'manual' && (
        <ManualBody
          adapters={adapters}
          manualIp={form.manualIp}
          nick={form.nick}
          adapterId={form.adapterId}
          onIpChange={form.setManualIp}
          onNickChange={form.setNick}
          onAdapterChange={form.setAdapterId}
        />
      )}

      {showConfigure && (
        <CustomCredentialsCheckbox checked={form.customSshCredentials} onChange={form.setCustomSshCredentials} />
      )}

      <AddPrinterFoot canAdd={form.canAdd} onClose={onClose} onAdd={handleAdd} />
    </>
  )
}
