// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { adapterOffer, adapterOfferFor, setAdapterOffer } from './offers'
import type { AnsweredListing } from './offers'

function listedAt(version: string): AnsweredListing {
  return { state: 'listed', version, downloadUrl: `https://example.invalid/acme-${version}.b3` }
}

describe('adapterOffer', () => {
  it('offers nothing when the listed version is the one held', () => {
    expect(adapterOffer(listedAt('1.2.0'), '1.2.0', undefined)).toBeNull()
  })

  it('offers an update to a newer listed version', () => {
    expect(adapterOffer(listedAt('1.10.0'), '1.9.0', undefined)).toEqual({ kind: 'update', version: '1.10.0' })
  })

  it('offers a rollback, with the reason, when the held version was pulled', () => {
    expect(adapterOffer(listedAt('1.2.0'), '1.3.0', 'it stops prints')).toEqual({ kind: 'rollback', version: '1.2.0', pulledReason: 'it stops prints' })
  })

  it('tells the user the adapter was pulled when the list no longer names it', () => {
    expect(adapterOffer({ state: 'absent' }, '1.2.0', 'withdrawn')).toEqual({ kind: 'pulled', pulledReason: 'withdrawn' })
  })
})

describe('the offer held for an adapter', () => {
  it('is kept until it is cleared', () => {
    setAdapterOffer('offered-printer', { kind: 'update', version: '2.0.0' })

    expect(adapterOfferFor('offered-printer')).toEqual({ kind: 'update', version: '2.0.0' })
    setAdapterOffer('offered-printer', null)
    expect(adapterOfferFor('offered-printer')).toBeUndefined()
  })
})
