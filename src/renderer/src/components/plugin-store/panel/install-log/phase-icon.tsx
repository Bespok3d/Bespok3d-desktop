// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { IconCheckCircle, IconAlert } from '../../../../design-system/icons'

export function PhaseIcon({ ok }: { ok: boolean }) {
  return ok
    ? <IconCheckCircle size={14} className="install-icon-ok" />
    : <IconAlert size={14} className="u-err u-shrink-0" />
}
