// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi } from 'vitest'
import { readdirSync, readFileSync } from 'fs'
import { join } from 'path'

type IpcListener = (...args: unknown[]) => unknown

const hoisted = vi.hoisted(() => ({ listeners: new Map<string, IpcListener>() }))

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, listener: IpcListener) => hoisted.listeners.set(channel, listener),
    on: (channel: string, listener: IpcListener) => hoisted.listeners.set(channel, listener),
  },
}))
vi.mock('./app-page', () => ({ isAppPage: (pageUrl: string) => pageUrl === 'app://page' }))

import { handleFromApp, onFromApp } from './app-ipc'

const APP_PAGE_EVENT = { senderFrame: { url: 'app://page' } }
const FOREIGN_PAGE_EVENT = { senderFrame: { url: 'https://example.com/' } }
const GONE_FRAME_EVENT = { senderFrame: null }

function registered(channel: string): IpcListener {
  const listener = hoisted.listeners.get(channel)
  if (!listener) throw new Error(`nothing registered on ${channel}`)

  return listener
}

describe('an invoke channel', () => {
  handleFromApp('fixture:invoke', (_event, value: unknown) => `answered ${String(value)}`)

  it('answers the app page', () => {
    expect(registered('fixture:invoke')(APP_PAGE_EVENT, 'ping')).toBe('answered ping')
  })

  it('refuses any other page', () => {
    expect(() => registered('fixture:invoke')(FOREIGN_PAGE_EVENT, 'ping')).toThrow("did not come from the app's own page")
  })

  it('refuses a frame that is already gone', () => {
    expect(() => registered('fixture:invoke')(GONE_FRAME_EVENT, 'ping')).toThrow("did not come from the app's own page")
  })
})

describe('a synchronous channel', () => {
  const answer = vi.fn((event: { returnValue: unknown }) => { event.returnValue = 'answered' })
  onFromApp('fixture:sync', answer)

  it('answers the app page', () => {
    const event = { ...APP_PAGE_EVENT, returnValue: undefined }
    registered('fixture:sync')(event)
    expect(event.returnValue).toBe('answered')
  })

  it('gives any other page null without running the handler, so its sender does not hang', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    answer.mockClear()
    const event = { ...FOREIGN_PAGE_EVENT, returnValue: undefined }
    registered('fixture:sync')(event)
    expect(event.returnValue).toBeNull()
    expect(answer).not.toHaveBeenCalled()
  })
})

function mainSourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return mainSourceFiles(path)

    return /\.ts$/.test(entry.name) && !/\.test(\.helpers)?\.ts$/.test(entry.name) ? [path] : []
  })
}

describe('the caller check', () => {
  it('is the only door: no other main process file registers an IPC channel itself', () => {
    const doors = mainSourceFiles(__dirname)
      .filter((path) => !path.endsWith('app-ipc.ts'))
      .filter((path) => /ipcMain\.(handle|handleOnce|on|once|addListener)\(/.test(readFileSync(path, 'utf-8')))
    expect(doors).toEqual([])
  })
})
