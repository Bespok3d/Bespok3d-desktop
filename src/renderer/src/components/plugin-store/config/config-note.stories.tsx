// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { ConfigNote } from './config-note'
import '../plugin-store.css'

export default { title: 'Store / Config / ConfigNote' }

export function Warning() {
  return <ConfigNote tone="warn">This address cannot be reached right now.</ConfigNote>
}

export function Info() {
  return <ConfigNote tone="info">Showing what this computer last sent, Dec 1, 2026.</ConfigNote>
}
