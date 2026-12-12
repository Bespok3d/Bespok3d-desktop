// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// For handler tests that call a registered listener straight from the mocked ipcMain with a bare
// event: registers it unwrapped, because the caller check has its own tests in app-ipc.test.ts.
import { ipcMain } from 'electron'

export function handleFromApp(channel: string, listener: Parameters<typeof ipcMain.handle>[1]): void {
  ipcMain.handle(channel, listener)
}

export function onFromApp(channel: string, listener: Parameters<typeof ipcMain.on>[1]): void {
  ipcMain.on(channel, listener)
}
