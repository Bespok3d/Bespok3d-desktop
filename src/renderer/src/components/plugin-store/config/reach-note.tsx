// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useI18n } from '../../../i18n/context'

export interface ServiceReach {
  // The web address the printer was asked about.
  address: string
  answered: boolean
  // The http code it answered with, when the answer came back as one. An address nothing answers
  // at all has none.
  httpCode?: number
  // The printer that should have tried the address could not be asked, so nothing is known about it.
  unasked?: boolean
}

// The line under an address field: what is wrong with what was typed, or whether the address
// answered the printer, which is where the plugin uses it. Not reaching it is said as a warning,
// never a block: the person is the one who knows the network. A service that answers with an error
// says which one, because a 404 and a 401 are two different things to go and fix.
export function ReachNote({ checking, reach, shapeError }: {
  checking: boolean; reach: ServiceReach | null; shapeError: string | null
}) {
  const { t } = useI18n()
  if (shapeError) return <p className="config-error">{t(shapeError)}</p>
  if (checking) return <p className="config-reach">{t('store.address_checking')}</p>
  if (!reach) return null
  if (reach.unasked) return <p className="config-reach config-reach-warn">{t('store.address_printer_unasked')}</p>
  if (reach.answered) return <p className="config-reach config-reach-ok">{t('store.address_reachable_printer')}</p>
  if (reach.httpCode) return <p className="config-reach config-reach-warn">{t('store.address_http_error_printer', { code: reach.httpCode })}</p>

  return <p className="config-reach config-reach-warn">{t('store.address_unreachable_printer')}</p>
}
