// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PluginConfigField } from '../../../data/types'
import { hostnameLabel } from '../../../../../main/store/hostname-label'
import { AddressInput } from './address-input'

// A name the printer takes on a network. Leaving the field turns what was typed into the hostname
// the network will use, so the user sees the final name before saving instead of the plugin
// quietly falling back to its default. A name with nothing usable in it empties the field, which
// every form reads as "not set", so the user sees it was refused.
export function HostnameField({ field, value, onChange }: {
  field: PluginConfigField; value: string; onChange: (next: string) => void
}) {
  function showFinalHostname() {
    const hostname = hostnameLabel(value)
    if (hostname !== value) onChange(hostname)
  }

  return <AddressInput placeholder={field.placeholder} value={value} onChange={onChange} onLeave={showFinalHostname} />
}
