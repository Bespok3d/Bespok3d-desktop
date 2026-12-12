// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PluginConfigField } from '../../../data/types'
import { cleanServiceAddress, serviceAddressError, serviceWebAddress } from '../../../data/address'
import { AddressInput } from './address-input'
import { ReachNote } from './reach-note'
import { useServiceReach } from './use-service-reach'

// A host or host:port field. Whatever is in it is tried from the printer as soon as it stands still
// and reads as an address, because the printer is where the plugin uses it: a name this computer
// resolves can still be unknown to the printer. Leaving the field additionally tidies what was typed,
// so a pasted browser link becomes the host and port the plugin asks for.
export function AddressField({ field, value, onChange }: {
  field: PluginConfigField; value: string; onChange: (next: string) => void
}) {
  const { checking, reach } = useServiceReach(value, serviceWebAddress)

  function tidyWhatWasPasted() {
    const cleaned = cleanServiceAddress(value)
    if (cleaned !== value) onChange(cleaned)
  }

  return (
    <>
      <AddressInput placeholder={field.placeholder} value={value} onChange={onChange} onLeave={tidyWhatWasPasted} />
      <ReachNote checking={checking} reach={reach} shapeError={serviceAddressError(value)} />
    </>
  )
}
