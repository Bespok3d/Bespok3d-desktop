// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useAsyncResource } from '../../common/hooks/useAsyncResource'
import { useSettledValue } from '../../common/hooks/useSettledValue'
import { useAddressCheckPrinter } from './address-check-printer'
import { reachFromPrinter } from './printer-reach'

// Long enough that typing an address is not chased keystroke by keystroke, short enough that the
// answer is there while the person is still looking at the field.
const TYPING_PAUSE_MS = 500

// Whether the web address behind a field answers the printer, asked again every time it stops
// changing: a protocol picked, a port corrected, a name pasted, or the plugin's own port setting
// edited beside it. Waiting for the field to be left was too late, because choosing a protocol never
// leaves it. It is asked again when the printer changes too, since the answer belongs to the printer
// that gave it. `webAddress` is null while the field holds nothing usable.
export function useServiceReach(webAddress: string | null) {
  const printerId = useAddressCheckPrinter()
  const settled = useSettledValue(webAddress, TYPING_PAUSE_MS)
  const { value, loading } = useAsyncResource(() => reachFromPrinter(settled, printerId), [settled, printerId])

  return {
    checking: loading && webAddress !== null && settled === webAddress,
    reach: webAddress !== null && value?.address === webAddress ? value : null,
  }
}
