// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { ConfirmActionDialog } from './ConfirmActionDialog'
import { IconInfo } from '../../../design-system/icons'

export default { title: 'Common / Confirm action dialog' }

function noop() {}

export function Danger() {
  return <ConfirmActionDialog title="Remove Spoolman?" summary="It stops working on this printer." detail="Its data stays until you erase it." confirmLabel="Remove" danger onConfirm={noop} onCancel={noop} />
}

export function Info() {
  return <ConfirmActionDialog title="Update now?" summary="The printer restarts its services." detail="Nothing else changes." confirmLabel="Update" onConfirm={noop} onCancel={noop} />
}

export function WarnWithInfoIcon() {
  return <ConfirmActionDialog title="Daemon version unknown" summary="The printer did not say which daemon it runs." detail="Nothing else changes." confirmLabel="Install anyway" tone="warn" icon={IconInfo} onConfirm={noop} onCancel={noop} />
}

export function Busy() {
  return <ConfirmActionDialog title="Remove Spoolman?" summary="Removing." detail="Nothing else changes." confirmLabel="Remove" danger busy onConfirm={noop} onCancel={noop} />
}

export function WithSuppressOption() {
  return <ConfirmActionDialog title="Restart?" summary="Takes about a minute." detail="Nothing else changes." confirmLabel="Restart" suppressKey="story-restart" onConfirm={noop} onCancel={noop} />
}
