// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { makeSource } from '../../../../test/fixtures'
import {
  displayVersion, followChoices, isCurrentInstall, isHiddenRow, offeredChannels, showsOnPrinterRow,
  sortNewestFirst,
} from './rows'

const STABLE_ONE = makeSource({ version: '1.0.0', channel: 'stable' })
const OFFICIAL_URL = STABLE_ONE.registryUrl
const TESTING_TWO = makeSource({ version: '1.2.0', channel: 'testing' })
const RC_TWO = makeSource({ version: '1.2.0', channel: 'rc' })
const EXPERIMENT_THREE = makeSource({ version: '1.3.0', channel: 'experiment' })
const LOCAL_EXPERIMENT = makeSource({ version: '0.9.0', channel: 'experiment', local: true, trust: 'any', registryUrl: 'local' })
const NOTHING_INSTALLED = {}

describe('the order of the versions list', () => {
  it('puts the newest version first', () => {
    expect(sortNewestFirst([STABLE_ONE, EXPERIMENT_THREE, TESTING_TWO]).map((source) => source.version))
      .toEqual(['1.3.0', '1.2.0', '1.0.0'])
  })

  it('lists the more stable channel first when two rows carry the same version', () => {
    expect(sortNewestFirst([TESTING_TWO, RC_TWO]).map((source) => source.channel))
      .toEqual(['rc', 'testing'])
  })

  it('leaves the list it was given untouched', () => {
    const given = [STABLE_ONE, EXPERIMENT_THREE]
    sortNewestFirst(given)
    expect(given).toEqual([STABLE_ONE, EXPERIMENT_THREE])
  })
})

describe('which rows hide behind "Show all versions"', () => {
  const visibility = { installed: NOTHING_INSTALLED, pickedKeys: [] }

  it('hides a row on a switched-off channel', () => {
    expect(isHiddenRow(TESTING_TWO, { ...visibility, disabledChannels: ['testing'] })).toBe(true)
  })

  it('shows a row on a channel the user follows', () => {
    expect(isHiddenRow(STABLE_ONE, { ...visibility, disabledChannels: ['testing'] })).toBe(false)
  })

  it('never hides a file on this machine, whatever its channel', () => {
    expect(isHiddenRow(LOCAL_EXPERIMENT, { ...visibility, disabledChannels: ['experiment'] })).toBe(false)
  })

  it('never hides the row the user picked', () => {
    const picked = `${OFFICIAL_URL}::testing`
    expect(isHiddenRow(TESTING_TWO, { disabledChannels: ['testing'], pickedKeys: [undefined, picked], installed: NOTHING_INSTALLED })).toBe(false)
  })

  it('never hides what the printer runs', () => {
    const installed = { installedSource: OFFICIAL_URL, installedChannel: 'testing' as const, installedVersion: '1.2.0' }
    expect(isHiddenRow(TESTING_TWO, { disabledChannels: ['testing'], pickedKeys: [], installed })).toBe(false)
  })
})

describe('the row that is the current install', () => {
  const installed = { installedSource: OFFICIAL_URL, installedChannel: 'stable' as const, installedVersion: '1.0.0' }

  it('is the installed list and channel at the installed version', () => {
    expect(isCurrentInstall(STABLE_ONE, installed)).toBe(true)
  })

  it('is not the installed list once it offers another version', () => {
    expect(isCurrentInstall(makeSource({ version: '1.1.0' }), installed)).toBe(false)
  })

  it('does not exist when nothing is installed', () => {
    expect(isCurrentInstall(STABLE_ONE, NOTHING_INSTALLED)).toBe(false)
  })
})

describe('the read-only "on the printer" row', () => {
  it('shows when no row offers the installed build any more', () => {
    const installed = { installedSource: OFFICIAL_URL, installedChannel: 'stable' as const, installedVersion: '0.8.0' }
    expect(showsOnPrinterRow([STABLE_ONE], installed)).toBe(true)
  })

  it('stays away when a row is the current install', () => {
    const installed = { installedSource: OFFICIAL_URL, installedChannel: 'stable' as const, installedVersion: '1.0.0' }
    expect(showsOnPrinterRow([STABLE_ONE], installed)).toBe(false)
  })

  it('stays away when nothing is installed', () => {
    expect(showsOnPrinterRow([STABLE_ONE], NOTHING_INSTALLED)).toBe(false)
  })
})

describe('the channel chips and the follow picker', () => {
  it('offers each channel the rows carry, once, in channel order', () => {
    expect(offeredChannels([EXPERIMENT_THREE, STABLE_ONE, TESTING_TWO, makeSource({ channel: 'stable' })]))
      .toEqual(['stable', 'testing', 'experiment'])
  })

  it('lets the user follow only the channels they have not switched off', () => {
    expect(followChoices(['testing', 'experiment'], 'stable')).toEqual(['lts', 'stable', 'rc'])
  })

  it('keeps the channel the plugin follows among the choices after the user switched it off', () => {
    expect(followChoices(['testing', 'experiment'], 'testing')).toEqual(['lts', 'stable', 'rc', 'testing'])
  })
})

describe('the version a row shows', () => {
  it('drops the build metadata', () => {
    expect(displayVersion('0.1.7+dev.bb3a283c')).toBe('0.1.7')
  })
})
