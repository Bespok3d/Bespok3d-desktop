// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { AutoUpdateRow } from './auto-update-row'
import '../../plugin-store.css'

export default { title: 'Store / Plugin panel / Update automatically' }

function noop(): void {}

export function Off() {
  return <div className="panel-body"><AutoUpdateRow on={false} onChange={noop} /></div>
}

export function On() {
  return <div className="panel-body"><AutoUpdateRow on onChange={noop} /></div>
}
