// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { NewPluginNotice } from './NewPluginNotice'

export default { title: 'App / Notification center / New plugin notice' }

function ignoreChoice(): void {}

export function CameraPluginOnStable() {
  return <NewPluginNotice title="Camera Stream" tagline="Live view of the print bed in the app." category="camera" channel="stable" onOpen={ignoreChoice} onDismiss={ignoreChoice} />
}

export function TuningPluginOnExperiment() {
  return <NewPluginNotice title="Pressure Advance Tuner" tagline="Finds the pressure advance of each filament." category="tuning" channel="experiment" onOpen={ignoreChoice} onDismiss={ignoreChoice} />
}
