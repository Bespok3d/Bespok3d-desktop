// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { BrowserWindow } from 'electron'
import type { InstallLogPhase } from '@bespok3d/contract'
import { phaseStepOf, type UploadProgressEvent } from '../daemon-client/feeds/install-progress'
import type { AppStepKey, LiveStep } from './live-steps'

export interface PluginProgressEvent {
  printerId: string
  pluginId: string
  step: LiveStep
}

// A window closed while the printer works must not abort the work: the step is only news for it.
function sendProgress(win: BrowserWindow, printerId: string, pluginId: string, step: LiveStep): void {
  if (win.isDestroyed()) return
  win.webContents.send('store:plugin:progress', { printerId, pluginId, step } as PluginProgressEvent)
}

export function sendAppStep(win: BrowserWindow, printerId: string, pluginId: string, key: AppStepKey, values?: Record<string, string>): void {
  sendProgress(win, printerId, pluginId, values ? { kind: 'app', key, values } : { kind: 'app', key })
}

export function sendPhaseStep(win: BrowserWindow, printerId: string, pluginId: string, phase: InstallLogPhase): void {
  sendProgress(win, printerId, pluginId, { kind: 'phase', ...phaseStepOf(phase) })
}

export function sendUpload(win: BrowserWindow, printerId: string, sent: number, total: number): void {
  if (!win.isDestroyed()) win.webContents.send('store:uploadProgress', { printerId, sent, total } as UploadProgressEvent)
}
