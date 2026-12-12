// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { chooseAdapterCopy, type CopiesAtHand } from './copy-choice'

const URL_120 = 'https://example.test/acme-1.2.0.b3'
const NOTHING_AT_HAND: CopiesAtHand = { bundledVersion: null, storedVersions: [], lastChosen: null }

function listed(version: string) {
  return { state: 'listed' as const, version, downloadUrl: `https://example.test/acme-${version}.b3` }
}

describe('chooseAdapterCopy, when the list offers a version', () => {
  it('downloads the listed copy on a fresh install with nothing at hand', () => {
    expect(chooseAdapterCopy(listed('1.2.0'), NOTHING_AT_HAND)).toEqual({ source: 'download', version: '1.2.0', downloadUrl: URL_120 })
  })

  it('downloads a listed copy newer than the bundled one', () => {
    expect(chooseAdapterCopy(listed('1.2.0'), { ...NOTHING_AT_HAND, bundledVersion: '1.0.0' })).toEqual({ source: 'download', version: '1.2.0', downloadUrl: URL_120 })
  })

  it('uses a stored copy of the listed version instead of downloading it again', () => {
    expect(chooseAdapterCopy(listed('1.2.0'), { ...NOTHING_AT_HAND, bundledVersion: '1.0.0', storedVersions: ['1.2.0'] })).toEqual({ source: 'stored', version: '1.2.0' })
  })

  it('uses the bundled copy when the list offers that same version', () => {
    expect(chooseAdapterCopy(listed('1.0.0'), { ...NOTHING_AT_HAND, bundledVersion: '1.0.0' })).toEqual({ source: 'bundled', version: '1.0.0' })
  })

  it('takes the listed version even when it is older than the bundled one, because the newer one was pulled', () => {
    expect(chooseAdapterCopy(listed('0.9.0'), { ...NOTHING_AT_HAND, bundledVersion: '1.0.0' })).toEqual(expect.objectContaining({ source: 'download', version: '0.9.0' }))
  })
})

describe('chooseAdapterCopy, when the list is unreachable or the adapter is pulled', () => {
  it('uses the bundled copy offline on a fresh install', () => {
    expect(chooseAdapterCopy({ state: 'unreachable' }, { ...NOTHING_AT_HAND, bundledVersion: '1.0.0' })).toEqual({ source: 'bundled', version: '1.0.0' })
  })

  it('keeps the copy the last job ran when the list is unreachable', () => {
    const atHand = { bundledVersion: '1.0.0', storedVersions: ['0.9.0'], lastChosen: { version: '0.9.0', bundledVersion: '1.0.0' } }

    expect(chooseAdapterCopy({ state: 'unreachable' }, atHand)).toEqual({ source: 'stored', version: '0.9.0' })
  })

  it('keeps the copy the last job ran when the list no longer offers the adapter', () => {
    const atHand = { bundledVersion: '1.0.0', storedVersions: ['1.2.0'], lastChosen: { version: '1.2.0', bundledVersion: '1.0.0' } }

    expect(chooseAdapterCopy({ state: 'absent' }, atHand)).toEqual({ source: 'stored', version: '1.2.0' })
  })

  it('takes the newer bundled copy over the last choice once the app was updated', () => {
    const atHand = { bundledVersion: '1.5.0', storedVersions: ['1.2.0'], lastChosen: { version: '1.2.0', bundledVersion: '1.0.0' } }

    expect(chooseAdapterCopy({ state: 'absent' }, atHand)).toEqual({ source: 'bundled', version: '1.5.0' })
  })

  it('keeps a stored last choice newer than the bundled copy of an updated app', () => {
    const atHand = { bundledVersion: '1.1.0', storedVersions: ['1.2.0'], lastChosen: { version: '1.2.0', bundledVersion: '1.0.0' } }

    expect(chooseAdapterCopy({ state: 'unreachable' }, atHand)).toEqual({ source: 'stored', version: '1.2.0' })
  })

  it('uses a stored copy offline when the note of the last choice is lost and nothing is bundled', () => {
    expect(chooseAdapterCopy({ state: 'unreachable' }, { ...NOTHING_AT_HAND, storedVersions: ['1.2.0'] })).toEqual({ source: 'stored', version: '1.2.0' })
  })

  it('keeps a newer stored copy over the bundled one when the note of the last choice is lost', () => {
    expect(chooseAdapterCopy({ state: 'unreachable' }, { ...NOTHING_AT_HAND, bundledVersion: '1.0.0', storedVersions: ['1.2.0'] })).toEqual({ source: 'stored', version: '1.2.0' })
  })

  it('has no copy when offline with nothing bundled and nothing stored', () => {
    expect(chooseAdapterCopy({ state: 'unreachable' }, NOTHING_AT_HAND)).toEqual({ source: 'none' })
  })
})
