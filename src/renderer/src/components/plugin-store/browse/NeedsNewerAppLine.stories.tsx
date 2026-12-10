// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { NeedsNewerAppLine } from './NeedsNewerAppLine'
import '../plugin-store.css'

export default { title: 'Store / NeedsNewerApp' }

const HELD_BACK = [{ name: 'Camera', version: '2.0.0', minAppVersion: '0.8.0' }, { name: 'Spool Tracker', version: '1.4.0', minAppVersion: '0.8.0' }]

function ignore(): void {}

export function OffersUpdate() {
  return <NeedsNewerAppLine items={HELD_BACK} offer={{ kind: 'update' }} onUpdate={ignore} onWebsite={ignore} />
}

export function UpdateFound() {
  return <NeedsNewerAppLine items={HELD_BACK} offer={{ kind: 'found', version: '0.8.0' }} onUpdate={ignore} onWebsite={ignore} />
}

export function OffersWebsite() {
  return <NeedsNewerAppLine items={HELD_BACK} offer={{ kind: 'website' }} onUpdate={ignore} onWebsite={ignore} />
}
