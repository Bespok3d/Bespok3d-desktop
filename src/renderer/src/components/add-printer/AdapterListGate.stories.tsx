// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { AdapterListGate } from './AdapterListGate'

export default { title: 'Add printer / AdapterListGate' }

function askAgain() {
  return undefined
}

function adapterCount(adapters: AdapterInfo[]) {
  return <p>{adapters.length}</p>
}

export function Loading() {
  return <AdapterListGate read={{ adapters: undefined, failed: false, retry: askAgain }}>{adapterCount}</AdapterListGate>
}

export function Failed() {
  return <AdapterListGate read={{ adapters: undefined, failed: true, retry: askAgain }}>{adapterCount}</AdapterListGate>
}
