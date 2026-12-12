// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The adapter client runs in a window nobody sees. Chromium drops the renderer of a hidden window to
// the background priority band whatever backgroundThrottling says, and on a busy machine that
// renderer then misses the handshake and step limits. The switch is read only before the app is ready.
import { app } from 'electron'

export const NO_RENDERER_BACKGROUNDING = 'disable-renderer-backgrounding'

export function keepAdapterRendererForeground(): void {
  app.commandLine.appendSwitch(NO_RENDERER_BACKGROUNDING)
}
