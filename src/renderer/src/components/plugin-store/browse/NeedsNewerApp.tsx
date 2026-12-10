// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { NeedsNewerApp } from '../../../../../main/registry/model'
import { useNewerAppOffer } from './useNewerAppOffer'
import { NeedsNewerAppLine } from './NeedsNewerAppLine'

// Items this app is too old for are left out of the store, so without this line they would just be
// missing. It names them and offers the way to get them: the app's own updater, or the website.
export function NeedsNewerAppNotice({ items }: { items: NeedsNewerApp[] }) {
  const { offer, startUpdate, openWebsite } = useNewerAppOffer(items)
  if (items.length === 0) return null

  return <NeedsNewerAppLine items={items} offer={offer} onUpdate={startUpdate} onWebsite={openWebsite} />
}
