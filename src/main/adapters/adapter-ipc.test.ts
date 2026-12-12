// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { openedAdapterFixture } from './adapter-package.test.helpers'
import { applyAdapterOffer } from './adapter-ipc'
import { rememberAdapter } from './catalogue'
import { openChosenAdapter } from './index'
import { adapterOfferFor, setAdapterOffer } from './offers'

vi.mock('../app-ipc', () => import('../app-ipc.test.helpers'))
vi.mock('electron', () => ({ app: { getPath: () => '/nonexistent', getVersion: () => '0.7.8' }, ipcMain: { handle: vi.fn() } }))
vi.mock('@electron-toolkit/utils', () => ({ is: { dev: true } }))
vi.mock('./index', () => ({ openChosenAdapter: vi.fn() }))

function openingVersion(adapterId: string, version: string): void {
  const opened = openedAdapterFixture(adapterId, version)
  vi.mocked(openChosenAdapter).mockImplementation(() => {
    rememberAdapter(opened)

    return Promise.resolve(opened)
  })
}

beforeEach(() => {
  vi.mocked(openChosenAdapter).mockReset()
})

describe('applyAdapterOffer', () => {
  it('moves to the offered version only when the user presses the button, then clears the offer', async () => {
    rememberAdapter(openedAdapterFixture('applied-printer', '1.2.0'))
    setAdapterOffer('applied-printer', { kind: 'update', version: '1.3.0' })
    openingVersion('applied-printer', '1.3.0')

    await expect(applyAdapterOffer('applied-printer')).resolves.toMatchObject({ version: '1.3.0' })
    expect(adapterOfferFor('applied-printer')).toBeUndefined()
  })

  it('leaves the offer up when the offered copy could not be fetched', async () => {
    rememberAdapter(openedAdapterFixture('offline-printer', '1.3.0'))
    setAdapterOffer('offline-printer', { kind: 'rollback', version: '1.2.0', pulledReason: 'bug' })
    openingVersion('offline-printer', '1.3.0')

    await expect(applyAdapterOffer('offline-printer')).rejects.toThrow('could not be fetched')
    expect(adapterOfferFor('offline-printer')).toEqual({ kind: 'rollback', version: '1.2.0', pulledReason: 'bug' })
  })

  it('moves to the list\'s copy at the press when it moved on since the offer, and clears the offer', async () => {
    rememberAdapter(openedAdapterFixture('moved-printer', '1.2.0'))
    setAdapterOffer('moved-printer', { kind: 'update', version: '1.3.0' })
    openingVersion('moved-printer', '1.4.0')

    await expect(applyAdapterOffer('moved-printer')).resolves.toMatchObject({ version: '1.4.0' })
    expect(adapterOfferFor('moved-printer')).toBeUndefined()
  })

  it('fetches once when the user presses twice', async () => {
    rememberAdapter(openedAdapterFixture('twice-printer', '1.2.0'))
    setAdapterOffer('twice-printer', { kind: 'update', version: '1.3.0' })
    openingVersion('twice-printer', '1.3.0')

    await Promise.all([applyAdapterOffer('twice-printer'), applyAdapterOffer('twice-printer')])
    expect(openChosenAdapter).toHaveBeenCalledTimes(1)
  })

  it('changes nothing when there is no offer to act on', async () => {
    rememberAdapter(openedAdapterFixture('settled-printer', '1.2.0'))

    await expect(applyAdapterOffer('settled-printer')).resolves.toMatchObject({ version: '1.2.0' })
    expect(openChosenAdapter).not.toHaveBeenCalled()
  })
})
