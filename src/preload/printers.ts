// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { ipcRenderer } from 'electron'
import { subscribe } from './subscribe'
import type { PublicPrinterRecord } from '../main/printers'
import type { AdapterInfo } from '../main/adapters/catalogue'
import type { EnrollProgressEvent, SshCheckResult } from '../main/enrollment'
import type { PrintStateEvent } from '../main/daemon-client/feeds/print-state'
import type { ActiveWatchEvent } from '../main/daemon-client/feeds/active-watch'
import type { ActiveWatchSetting } from '../main/daemon-client/active-watch-client'
import type { CheckDaemonResult } from '../main/daemon-client/status'
import type { BatchResult } from '../main/daemon-client/batch-result'
import type { PrinterLogin } from '../main/printers/ssh-login'

export const printersApi = {
  load: (): Promise<PublicPrinterRecord[]> => ipcRenderer.invoke('printers:load'),
  save: (rec: PublicPrinterRecord): Promise<void> => ipcRenderer.invoke('printers:save', rec),
  patch: (id: string, fields: Partial<PublicPrinterRecord>): Promise<void> =>
    ipcRenderer.invoke('printers:patch', id, fields),
  remove: (id: string): Promise<void> => ipcRenderer.invoke('printers:remove', id),
  ping: (ip: string): Promise<boolean> => ipcRenderer.invoke('printers:ping', ip),
  checkSshOpen: (printerId: string, ip: string): Promise<boolean> => ipcRenderer.invoke('printers:checkSshOpen', printerId, ip),
  checkWriteLayer: (printerId: string): Promise<boolean | null> => ipcRenderer.invoke('printers:checkWriteLayer', printerId),
  checkDaemon: (printerId: string): Promise<CheckDaemonResult> =>
    ipcRenderer.invoke('printers:checkDaemon', printerId),
  adapterGet: (id: string): Promise<AdapterInfo | null> =>
    ipcRenderer.invoke('printers:adapter:get', id),
  adaptersList: (): Promise<AdapterInfo[]> =>
    ipcRenderer.invoke('printers:adapters:list'),
  adapterApplyOffer: (adapterId: string): Promise<AdapterInfo | null> =>
    ipcRenderer.invoke('printers:adapters:apply-offer', adapterId),
  checkSsh: (ip: string, login: PrinterLogin): Promise<SshCheckResult> =>
    ipcRenderer.invoke('printers:checkSsh', ip, login),
  // null: the user closed the file picker without choosing a key.
  pickKeyFile: (): Promise<string | null> => ipcRenderer.invoke('printers:pickKeyFile'),
  // forced: launched from the Force menu, so a printer's newer daemon is not kept. See compat/installed-daemon.
  enroll: (printerId: string, ip: string, adapterId: string, login: PrinterLogin, retryFromStepId?: string, forced?: boolean): Promise<void> =>
    ipcRenderer.invoke('printers:enroll', printerId, ip, adapterId, login, retryFromStepId, forced),
  // Stop the operation running on this printer at the next step boundary.
  cancelOp: (printerId: string): Promise<void> => ipcRenderer.invoke('printers:cancelOp', printerId),
  deactivate: (printerId: string, ip: string, login: PrinterLogin): Promise<void> =>
    ipcRenderer.invoke('printer:deactivate', printerId, ip, login),
  // Answers what re-applying the plugins did to each one, so a plugin left switched off can be reported.
  reactivate: (printerId: string, ip: string, login: PrinterLogin): Promise<BatchResult> =>
    ipcRenderer.invoke('printer:reactivate', printerId, ip, login),
  // removeData: also remove the printer's Bespok3d config folder, settings and plugin data included.
  uninstall: (printerId: string, ip: string, login: PrinterLogin, removeData?: boolean): Promise<void> =>
    ipcRenderer.invoke('printer:uninstall', printerId, ip, login, removeData),
  // adapterId is for the reboot that follows a removal: the record is gone by then, and the adapter is
  // what knows how this printer is told to go down.
  reboot: (printerId: string, ip: string, login: PrinterLogin, adapterId?: string): Promise<void> =>
    ipcRenderer.invoke('printer:reboot', printerId, ip, login, adapterId),
  repair: (printerId: string, ip: string, login: PrinterLogin, forced?: boolean): Promise<void> =>
    ipcRenderer.invoke('printer:repair', printerId, ip, login, forced),
  updateDaemon: (printerId: string, ip: string, login: PrinterLogin): Promise<void> =>
    ipcRenderer.invoke('printer:update-daemon', printerId, ip, login),
  updateJinni: (printerId: string, ip: string, login: PrinterLogin): Promise<void> =>
    ipcRenderer.invoke('printer:update-jinni', printerId, ip, login),
  resetAccess: (printerId: string, ip: string, login: PrinterLogin): Promise<void> =>
    ipcRenderer.invoke('printer:reset-access', printerId, ip, login),
  onEnrollProgress: (callback: (event: EnrollProgressEvent) => void): (() => void) =>
    subscribe('printers:enroll:progress', callback),
  watchPrintState: (printerId: string): Promise<void> =>
    ipcRenderer.invoke('printers:watchPrintState', printerId),
  unwatchPrintState: (printerId: string): Promise<void> =>
    ipcRenderer.invoke('printers:unwatchPrintState', printerId),
  onPrintState: (callback: (event: PrintStateEvent) => void): (() => void) =>
    subscribe('printer:printState', callback),
  watchActiveWatch: (printerId: string): Promise<void> =>
    ipcRenderer.invoke('printers:watchActiveWatch', printerId),
  unwatchActiveWatch: (printerId: string): Promise<void> =>
    ipcRenderer.invoke('printers:unwatchActiveWatch', printerId),
  onActiveWatch: (callback: (event: ActiveWatchEvent) => void): (() => void) =>
    subscribe('printer:activeWatch', callback),
  // null: the printer's daemon is older than the active watch.
  activeWatchSetting: (printerId: string): Promise<ActiveWatchSetting | null> =>
    ipcRenderer.invoke('printers:activeWatchSetting', printerId),
  saveActiveWatchSetting: (printerId: string, setting: ActiveWatchSetting): Promise<ActiveWatchSetting> =>
    ipcRenderer.invoke('printers:saveActiveWatchSetting', printerId, setting),
}
