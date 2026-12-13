// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { CardProgress } from './CardProgress'

export default { title: 'Store / Browse / CardProgress' }

export function Uploading() {
  return <div className="card" data-mode="working" style={{ maxWidth: 340 }}><CardProgress stepLabel="Sending the package" percent={42} /></div>
}

export function InstallingOnThePrinter() {
  return <div className="card" data-mode="working" style={{ maxWidth: 340 }}><CardProgress stepLabel="Installing on the printer" /></div>
}
