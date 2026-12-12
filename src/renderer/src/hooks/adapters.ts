// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect } from 'react'
import { useAsyncResource } from '../components/common/hooks/useAsyncResource'
import { useCatalog } from '../data/catalog'
import { adapterJinniOffer } from '../data/printers'
import type { JinniOffer } from '../data/printers'

// The three things a caller holding a printer's adapter id and nothing else needs from the adapter set
// this build ships: the avatar image, what the adapter calls the printer it drives ("Snapmaker U1"),
// and the device-side (jinni) build this build would install. Titles are what a printer card shows
// beside the nickname: the printer's own mDNS model is missing or generic on most networks, while the
// adapter is chosen at enrollment and is therefore always known.
export interface AdapterViews {
  icons: Record<string, string>
  titles: Record<string, string>
  jinniOffers: Record<string, JinniOffer>
}

// An adapter that declares nothing for the field is left out, so a missing key reads as "not declared"
// rather than an empty string.
function declaredField(adapters: AdapterInfo[], field: 'icon' | 'title'): Record<string, string> {
  const declared = adapters.filter((adapter) => adapter[field])

  return Object.fromEntries(declared.map((adapter) => [adapter.id, adapter[field] as string]))
}

function jinniOffers(adapters: AdapterInfo[]): Record<string, JinniOffer> {
  const offered = adapters.flatMap((adapter) => {
    const offer = adapterJinniOffer(adapter)

    return offer ? [[adapter.id, offer] as const] : []
  })

  return Object.fromEntries(offered)
}

// The adapters as the last catalog read left them, read again after every read, since a read brings
// in an adapter newly listed, an update or a pulled version.
export function useAdapterSet(): AdapterInfo[] {
  const { revision } = useCatalog()
  const { value } = useAsyncResource(() => window.b3d.printers.adaptersList(), [revision])

  return value ?? []
}

// A screen that lists adapters asks the lists again when it opens, so what was published, updated or
// pulled since shows without a trip to the store.
export function useAdaptersList(): AdapterInfo[] {
  const { refresh } = useCatalog()
  function askTheListsAgain() { refresh() }
  useEffect(askTheListsAgain, [])

  return useAdapterSet()
}

export function useAdapterViews(): AdapterViews {
  const adapters = useAdapterSet()

  return {
    icons: declaredField(adapters, 'icon'),
    titles: declaredField(adapters, 'title'),
    jinniOffers: jinniOffers(adapters),
  }
}
