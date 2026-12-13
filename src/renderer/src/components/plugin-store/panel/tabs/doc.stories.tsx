// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { PanelDoc } from './doc'
import { makePlugin } from '../../../../test/fixtures'
import '../../plugin-store.css'

export default { title: 'Store / Docs tab' }

export function WithDocAndHomepage() {
  return <PanelDoc plugin={makePlugin({ doc: 'Streams the printer camera.\n\nOpen the stream from any browser.', homepage: 'https://github.com/Bespok3d/u1-hw-camera' })} />
}

export function Empty() {
  return <PanelDoc plugin={makePlugin()} />
}
