// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { ipcMain } from 'electron'
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron'
import { isAppPage } from './app-page'

// Every IPC channel of the app is registered here and nowhere else, so every one answers only the
// app's own page. Any frame can send IPC, and the handlers read secrets, write files and reach the
// printers; a page the window was tricked into showing must get none of that.

type InvokeListener = Parameters<typeof ipcMain.handle>[1]
type SendListener = Parameters<typeof ipcMain.on>[1]

// senderFrame is null when the frame navigated away or closed before the message was handled.
function sentByAppPage(event: IpcMainEvent | IpcMainInvokeEvent): boolean {
  return !!event.senderFrame && isAppPage(event.senderFrame.url)
}

function refusal(channel: string): Error {
  return new Error(`Refused ${channel}: the call did not come from the app's own page`)
}

export function handleFromApp(channel: string, listener: InvokeListener): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (!sentByAppPage(event)) throw refusal(channel)

    return listener(event, ...args)
  })
}

// A synchronous sender waits for returnValue, so a refused one gets null back instead of hanging.
export function onFromApp(channel: string, listener: SendListener): void {
  ipcMain.on(channel, (event, ...args) => {
    if (sentByAppPage(event)) return void listener(event, ...args)
    console.warn(refusal(channel).message)
    event.returnValue = null
  })
}
