// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import type { ReactNode } from 'react'
import { IconPlus } from '../../../../design-system/icons'
import { Group } from '../../../common/Group'
import { Button } from '../../../common/Button'
import { ConfirmActionDialog, shouldSkipConfirm } from '../../../common/overlay/ConfirmActionDialog'
import type { Printer } from '../../../../data/types'
import { useI18n } from '../../../../i18n/context'
import { usePrinterActions, type PrinterActions } from '../../printer-actions'
import { printerCanRemoveData } from '../../../../data/remove-data'
import { PrinterRow } from './printer-row'
import { RemovalToggle } from './removal-toggle'

// The printer list plus every action the Settings shell can take on a printer. The shell receives
// this from the app; the actions are provided to the pane through PrinterActionsContext.
export interface PrinterManagementProps extends PrinterActions {
  printers: Printer[]
}

export interface PrintersPaneProps {
  printers: Printer[]
  adapters: AdapterInfo[]
}

type ConfirmKind = 'deactivate' | 'uninstall' | 'remove'
type PendingConfirm = { printerId: string; kind: ConfirmKind }

// The removal choices one dialog offers: whether to tear Bespok3d down at all is the Remove dialog's
// own question, and removing settings and data with it only exists on a printer that can.
interface RemovalChoices {
  alsoTeardown: boolean
  onTeardownChange: (value: boolean) => void
  removeData: boolean
  onRemoveDataChange: (value: boolean) => void
}

function RemoveDataChoice({ printer, choices }: { printer: Printer; choices: RemovalChoices }): ReactNode {
  const { t } = useI18n()
  if (!printerCanRemoveData(printer)) return null

  return <RemovalToggle label={t('printers.remove_data')} hint={t('printers.remove_data_hint')} on={choices.removeData} onChange={choices.onRemoveDataChange} />
}

function ConfirmDialogs({ pending, printer, choices, onConfirm, onCancel }: {
  pending: PendingConfirm | null
  printer: Printer | null
  choices: RemovalChoices
  onConfirm: () => void
  onCancel: () => void
}): ReactNode {
  const { t } = useI18n()
  if (!pending || !printer) return null
  const name = printer.nick || printer.model
  const { alsoTeardown, onTeardownChange } = choices

  if (pending.kind === 'deactivate') {
    return <ConfirmActionDialog title={t('printers.deactivate_title', { name })} summary={t('printers.deactivate_summary')} detail={t('printers.deactivate_detail')} confirmLabel={t('printers.deactivate')} suppressKey="b3d.confirm.deactivate" onConfirm={onConfirm} onCancel={onCancel} />
  }
  if (pending.kind === 'uninstall') {
    return <ConfirmActionDialog title={t('printers.uninstall_title', { name })} summary={t('printers.uninstall_summary')} detail={t('printers.uninstall_detail')} confirmLabel={t('printers.uninstall')} danger extra={<RemoveDataChoice printer={printer} choices={choices} />} onConfirm={onConfirm} onCancel={onCancel} />
  }

  return <ConfirmActionDialog title={t('printers.remove_title', { name })} summary={t('printers.remove_summary')} detail={t('printers.remove_detail')} confirmLabel={t('printers.remove')} danger={alsoTeardown} extra={<><RemovalToggle label={t('printers.remove_also_teardown')} hint={t('printers.remove_also_teardown_hint')} on={alsoTeardown} onChange={onTeardownChange} />{alsoTeardown && <RemoveDataChoice printer={printer} choices={choices} />}</>} onConfirm={onConfirm} onCancel={onCancel} />
}

export function PrintersPane({ printers, adapters }: PrintersPaneProps) {
  const { t } = useI18n()
  const actions = usePrinterActions()
  const [pending, setPending] = useState<PendingConfirm | null>(null)
  const [alsoTeardown, setAlsoTeardown] = useState(false)
  const [removeData, setRemoveData] = useState(false)

  function closePending() {
    setPending(null)
    setAlsoTeardown(false)
    setRemoveData(false)
  }

  function requestDeactivate(printerId: string) {
    if (shouldSkipConfirm('b3d.confirm.deactivate')) {
      actions.onDeactivatePrinter(printerId)

      return
    }
    setPending({ printerId, kind: 'deactivate' })
  }

  function handleConfirm() {
    if (!pending) return
    const { printerId, kind } = pending
    const teardown = alsoTeardown
    const withData = removeData
    closePending()
    if (kind === 'deactivate') actions.onDeactivatePrinter(printerId)
    else if (kind === 'uninstall' || (kind === 'remove' && teardown)) actions.onUninstallPrinter(printerId, withData)
    else actions.onRemovePrinter(printerId)
  }

  const pendingPrinter = pending ? printers.find((printer) => printer.id === pending.printerId) ?? null : null

  return (
    <>
      <div className="set-pane-intro">{t('printers.intro')}</div>

      <Group
        title={t('printers.my_printers')}
        action={
          <Button variant="outline" size="sm" onClick={actions.onAddPrinter}>
            <IconPlus size={13} /> {t('printers.add_printer')}
          </Button>
        }
      >
        {printers.length === 0 && <div className="set-empty">{t('printers.empty')}</div>}
        {printers.map((printer) => (
          <PrinterRow
            key={printer.id}
            printer={printer}
            adapters={adapters}
            onRemovePrinter={(id) => { setAlsoTeardown(false); setPending({ printerId: id, kind: 'remove' }) }}
            onUpdatePrinterIcon={actions.onUpdatePrinterIcon}
            onEnrollPrinter={actions.onEnrollPrinter}
            onRepair={actions.onRepairPrinter}
            onRecover={actions.onRecoverPrinter}
            onReinstall={actions.onReinstallPlugins}
            onViewEnrollmentLog={actions.onViewEnrollmentLog}
            onUpdateDaemon={actions.onUpdateDaemon}
            onUpdateJinni={actions.onUpdateJinni}
            onDeactivate={requestDeactivate}
            onReactivate={actions.onReactivatePrinter}
            onUninstall={(id) => setPending({ printerId: id, kind: 'uninstall' })}
            onSetCustomSshCredentials={actions.onSetCustomSshCredentials}
          />
        ))}
      </Group>

      <ConfirmDialogs
        pending={pending}
        printer={pendingPrinter}
        choices={{ alsoTeardown, onTeardownChange: setAlsoTeardown, removeData, onRemoveDataChange: setRemoveData }}
        onConfirm={handleConfirm}
        onCancel={closePending}
      />
    </>
  )
}
