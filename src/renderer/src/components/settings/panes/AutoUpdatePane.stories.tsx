// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { AutoUpdatePane } from './AutoUpdatePane'
import { makePrinter } from '../../../test/fixtures'
import '../settings.css'

export default { title: 'Settings / Auto-update' }

function noop() {}

// Spoolman and Fluidd update themselves in the catalog's settings; the printer has only Spoolman, so one
// row shows the version on the printer and the other shows none.
const PRINTER_WITH_SPOOLMAN = makePrinter({ installedIds: ['spoolman'], installedVersions: { spoolman: '1.1.0' } })

export function SomePluginsUpdateThemselves() {
  return <div className="settings-body"><AutoUpdatePane selectedPrinter={PRINTER_WITH_SPOOLMAN} onOpenPlugin={noop} /></div>
}
