// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { beforeEach, describe, expect, it } from 'vitest'
import { readLastChosen, readStoredCopy, removeStoredAdapter, saveDownloadedCopy, storedAdapterIds, storedVersions, writeLastChosen } from './adapter-store'

const ADAPTER = 'acme-printer'

describe('adapter store', () => {
  var storeRoot: string

  beforeEach(() => {
    storeRoot = join(mkdtempSync(join(tmpdir(), 'b3d-adapter-store-')), 'store')
  })

  it('lists nothing before any copy was saved', () => {
    expect(storedVersions(storeRoot, ADAPTER)).toEqual([])
    expect(readLastChosen(storeRoot, ADAPTER)).toBeNull()
  })

  it('keeps one file per version and reads the same bytes back', () => {
    saveDownloadedCopy(storeRoot, ADAPTER, '1.0.0', Buffer.from('first'))
    saveDownloadedCopy(storeRoot, ADAPTER, '1.1.0', Buffer.from('second'))

    expect(storedVersions(storeRoot, ADAPTER).sort()).toEqual(['1.0.0', '1.1.0'])
    expect(readStoredCopy(storeRoot, ADAPTER, '1.1.0').toString()).toBe('second')
    expect(readdirSync(join(storeRoot, ADAPTER)).sort()).toEqual(['1.0.0.b3', '1.1.0.b3'])
  })

  it('never counts a half-written copy as stored', () => {
    saveDownloadedCopy(storeRoot, ADAPTER, '1.0.0', Buffer.from('whole'))
    writeFileSync(join(storeRoot, ADAPTER, '1.1.0.b3.partial'), 'torn')

    expect(storedVersions(storeRoot, ADAPTER)).toEqual(['1.0.0'])
  })

  it.each(['../escape', '.hidden', 'a/b', ''])('refuses %j as an adapter name or version before touching the disk', (unsafeSegment) => {
    expect(() => saveDownloadedCopy(storeRoot, unsafeSegment, '1.0.0', Buffer.from('x'))).toThrow(/not a usable adapter name or version/)
    expect(() => saveDownloadedCopy(storeRoot, ADAPTER, unsafeSegment, Buffer.from('x'))).toThrow(/not a usable adapter name or version/)
    expect(existsSync(storeRoot)).toBe(false)
  })

  it('remembers the copy the last job used', () => {
    writeLastChosen(storeRoot, ADAPTER, { version: '1.1.0', bundledVersion: '1.0.0' })

    expect(readLastChosen(storeRoot, ADAPTER)).toEqual({ version: '1.1.0', bundledVersion: '1.0.0' })
  })

  it('treats a torn note as no note, so a job can still start', () => {
    writeLastChosen(storeRoot, ADAPTER, { version: '1.1.0', bundledVersion: null })
    writeFileSync(join(storeRoot, ADAPTER, 'chosen.json'), '{"version":')

    expect(readLastChosen(storeRoot, ADAPTER)).toBeNull()
  })
})

describe('storedAdapterIds', () => {
  var storeRoot: string

  beforeEach(() => {
    storeRoot = join(mkdtempSync(join(tmpdir(), 'b3d-adapter-store-')), 'store')
  })

  it('names no adapter before the store exists', () => {
    expect(storedAdapterIds(storeRoot)).toEqual([])
  })

  it('names each adapter holding a downloaded copy, and nothing else in the store', () => {
    saveDownloadedCopy(storeRoot, ADAPTER, '1.0.0', Buffer.from('copy'))
    writeLastChosen(storeRoot, 'only-a-note', { version: '1.0.0', bundledVersion: '1.0.0' })
    mkdirSync(join(storeRoot, 'kept', 'printer-1'), { recursive: true })
    writeFileSync(join(storeRoot, 'kept', 'printer-1', 'acme-printer.b3'), 'kept copy')
    mkdirSync(join(storeRoot, '.hidden'))
    writeFileSync(join(storeRoot, 'stray.b3'), 'not a directory')

    expect(storedAdapterIds(storeRoot)).toEqual([ADAPTER])
  })

  it('forgets every copy and the last choice of a removed adapter, and no other', () => {
    saveDownloadedCopy(storeRoot, ADAPTER, '1.0.0', Buffer.from('copy'))
    writeLastChosen(storeRoot, ADAPTER, { version: '1.0.0', bundledVersion: null })
    saveDownloadedCopy(storeRoot, 'other-printer', '1.0.0', Buffer.from('copy'))
    removeStoredAdapter(storeRoot, ADAPTER)

    expect(storedVersions(storeRoot, ADAPTER)).toEqual([])
    expect(readLastChosen(storeRoot, ADAPTER)).toBeNull()
    expect(storedAdapterIds(storeRoot)).toEqual(['other-printer'])
  })

  it('removes nothing, and does not fail, for an adapter never stored', () => {
    expect(() => removeStoredAdapter(storeRoot, ADAPTER)).not.toThrow()
  })
})
