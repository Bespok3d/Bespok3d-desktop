// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { PhaseIcon } from './phase-icon'

export default { title: 'Plugin store / Install log / PhaseIcon' }

export function Passed() {
  return <PhaseIcon ok />
}

export function Failed() {
  return <PhaseIcon ok={false} />
}
