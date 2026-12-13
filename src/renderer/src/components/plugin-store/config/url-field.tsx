// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PluginConfigField } from '../../../data/types'
import type { ServiceScheme } from '../../../data/service-url'
import { SERVICE_SCHEMES, serviceUrlError, typedScheme, withScheme } from '../../../data/service-url'
import { useI18n } from '../../../i18n/context'
import { AddressInput } from './address-input'
import { ReachNote } from './reach-note'
import { useServiceReach } from './use-service-reach'

// The whole address is what the plugin uses, so it is what the printer is asked, as typed.
function addressAsTyped(typed: string): string | null {
  if (serviceUrlError(typed)) return null

  return typed.trim()
}

// The whole address of a service, protocol and all, kept exactly as it is typed: some of these live
// behind a name and a certificate and only the person typing knows which. The protocol picker fills
// in the one part a bare host:port leaves open, and nothing else about what was typed is touched.
export function UrlField({ field, value, onChange }: {
  field: PluginConfigField; value: string; onChange: (next: string) => void
}) {
  const { t } = useI18n()
  const { checking, reach } = useServiceReach(addressAsTyped(value))

  function pickScheme(scheme: string) {
    onChange(withScheme(value, scheme as ServiceScheme))
  }

  return (
    <>
      <div className="config-url">
        <select
          className="input mono config-select"
          aria-label={t('store.address_protocol')}
          value={typedScheme(value) ?? ''}
          onChange={(event) => pickScheme(event.target.value)}
        >
          <option value="" disabled>{t('store.address_protocol')}</option>
          {SERVICE_SCHEMES.map((scheme) => <option key={scheme} value={scheme}>{scheme}</option>)}
        </select>
        <AddressInput placeholder={field.placeholder} value={value} inProtocolRow onChange={onChange} />
      </div>
      <ReachNote checking={checking} reach={reach} shapeError={serviceUrlError(value)} />
    </>
  )
}
