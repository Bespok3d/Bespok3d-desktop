// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { ipcMain } from 'electron'
import { getAdapter, listAdapters, serializeAdapter, type AdapterInfo } from './catalogue'
import { openChosenAdapter } from './index'
import { adapterOfferFor, setAdapterOffer } from './offers'

export function registerAdapterHandlers(): void {
  ipcMain.handle('printers:adapter:get', (_ev, id: string) => serializeAdapter(getAdapter(id)))
  ipcMain.handle('printers:adapters:list', () => listAdapters().map((def) => serializeAdapter(def)))
  ipcMain.handle('printers:adapters:apply-offer', (_ev, adapterId: string) => applyAdapterOffer(adapterId))
}

// The user pressed "Update my X adapter" or "Roll back my X adapter": only now does the copy the
// list names replace the one they hold. That is the list's copy at the press, which may be newer than
// the offer shown. A copy that could not be fetched leaves the offer up, so the user can press again.
// A second press while the first is fetching joins it rather than fetching the same copy twice.
const APPLYING = new Map<string, Promise<AdapterInfo | null>>()

export function applyAdapterOffer(adapterId: string): Promise<AdapterInfo | null> {
  const applying = APPLYING.get(adapterId) ?? applyOfferOnce(adapterId).finally(() => APPLYING.delete(adapterId))
  APPLYING.set(adapterId, applying)

  return applying
}

async function applyOfferOnce(adapterId: string): Promise<AdapterInfo | null> {
  const offer = adapterOfferFor(adapterId)
  const held = getAdapter(adapterId)
  if (!offer || offer.kind === 'pulled' || !held) return serializeAdapter(held)
  const opened = await openChosenAdapter(adapterId)
  if (opened.version === held.version) throw new Error(`The ${adapterId} adapter ${offer.version} could not be fetched; ${held.version} stays in use`)
  setAdapterOffer(adapterId, null)

  return serializeAdapter(getAdapter(adapterId))
}
