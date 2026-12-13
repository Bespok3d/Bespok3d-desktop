// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { ProgressBar } from './ProgressBar'
import { Spinner } from './Spinner'
import '../../../design-system/app.css'

export default { title: 'Common / Progress' }

export function Indeterminate() {
  return <ProgressBar label="Installing" />
}

export function Determinate() {
  return <ProgressBar percent={42} label="Sending" />
}

export function Spin() {
  return <Spinner />
}
