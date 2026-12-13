// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, beforeEach, vi } from 'vitest'
import type { BrowserWindow } from 'electron'

const printerSide = vi.hoisted(() => ({
  refusing: new Set<string>(),
  stillInstalled: ['spoolman'],
  deletedPackages: [] as string[],
  askedPrinters: [] as string[],
}))

vi.mock('./uninstall', () => ({
  runStoreUninstall: async (_win: unknown, printerId: string) => {
    printerSide.askedPrinters.push(printerId)
    if (printerSide.refusing.has(printerId)) throw new Error('the printer did not answer')

    return printerSide.stillInstalled
  },
}))
vi.mock('../registry/local', () => ({
  removeLocalPackage: (pluginId: string) => { printerSide.deletedPackages.push(pluginId) },
}))
vi.mock('../printers', () => ({
  loadPrinters: () => [{ id: 'printer-big', nick: 'Big U1' }, { id: 'printer-small', nick: 'Junior' }],
}))

import { runLocalRemove } from './local-remove'

const WINDOW = {} as BrowserWindow

beforeEach(() => {
  printerSide.refusing.clear()
  printerSide.deletedPackages.length = 0
  printerSide.askedPrinters.length = 0
})

// Removing a sideloaded plugin from several printers used to stop at the first refusal: the printers
// that did change were never reported, and the user was told nothing had changed.
describe('removing a sideloaded plugin from several printers', () => {
  it('reports each printer it left and deletes the copy on this computer', async () => {
    const result = await runLocalRemove(WINDOW, 'webcam-usb', ['printer-big', 'printer-small'])

    expect(result).toEqual({
      removedFrom: [
        { printerId: 'printer-big', nick: 'Big U1', installedIds: ['spoolman'] },
        { printerId: 'printer-small', nick: 'Junior', installedIds: ['spoolman'] },
      ],
      failedOn: [],
      packageError: null,
    })
    expect(printerSide.deletedPackages).toEqual(['webcam-usb'])
  })

  it('names the printer that refused, still reports the one that changed, and keeps the copy', async () => {
    printerSide.refusing.add('printer-big')
    const result = await runLocalRemove(WINDOW, 'webcam-usb', ['printer-big', 'printer-small'])

    expect(result.removedFrom).toEqual([{ printerId: 'printer-small', nick: 'Junior', installedIds: ['spoolman'] }])
    expect(result.failedOn).toEqual([{ printerId: 'printer-big', nick: 'Big U1', reason: 'the printer did not answer' }])
    expect(printerSide.deletedPackages).toEqual([])
  })

  it('deletes the copy when no printer was asked to change', async () => {
    const result = await runLocalRemove(WINDOW, 'webcam-usb', [])

    expect(result).toEqual({ removedFrom: [], failedOn: [], packageError: null })
    expect(printerSide.deletedPackages).toEqual(['webcam-usb'])
  })
})

// The id comes from the window, and the copy on this computer is deleted by a folder named after it.
describe('removing a plugin id that is not a plugin name', () => {
  it('refuses before asking any printer or deleting anything', async () => {
    await expect(runLocalRemove(WINDOW, '../outside', ['printer-big'])).rejects.toThrow('Invalid plugin id')

    expect(printerSide.askedPrinters).toEqual([])
    expect(printerSide.deletedPackages).toEqual([])
  })
})
