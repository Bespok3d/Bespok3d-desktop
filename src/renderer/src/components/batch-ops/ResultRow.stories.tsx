// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { ResultRow } from './ResultRow'

export default { title: 'Batch ops / Result row' }

export function EachStatus() {
  return (
    <ul className="batch-list">
      <ResultRow status="ok" title="Spoolman" message="Installed." />
      <ResultRow status="skipped" title="RFID NTAG" message="Not installed on this printer." />
      <ResultRow status="failed" title="USB Camera" message="The printer did not answer." />
    </ul>
  )
}
