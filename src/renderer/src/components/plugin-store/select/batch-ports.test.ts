// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { makeT } from '../../../i18n'
import { makePlugin } from '../../../test/fixtures'
import { batchPortError, installedUiPortHolders } from './batch-ports'

const englishText = makeT('en')

function webUi(id: string, title: string) {
  return makePlugin({ id, title, config: [{ key: `${id.toUpperCase()}_PORT`, label: 'Port', type: 'http-port', scope: 'global', default: '80' }] })
}

const fluidd = webUi('fluidd', 'Fluidd')
const mainsail = webUi('mainsail', 'Mainsail')
const camera = webUi('camera', 'Camera')

describe('installedUiPortHolders', () => {
  it('names each installed web UI with the port it holds', () => {
    const context = { catalogPlugins: [fluidd, mainsail], installedIds: ['fluidd'], savedVars: { FLUIDD_PORT: '81' }, printerId: 'printer-1', printActive: false, blockedActions: [] }

    expect(installedUiPortHolders(context)).toEqual([{ pluginId: 'fluidd', port: 81, title: 'Fluidd' }])
  })
})

describe('batchPortError', () => {
  const installedHolders = [{ pluginId: 'fluidd', port: 80, title: 'Fluidd' }]

  it('refuses a port an installed web UI holds, naming that UI', () => {
    const screen = { members: [mainsail], values: { mainsail: { MAINSAIL_PORT: '80' } }, installedHolders }

    expect(batchPortError(englishText, mainsail, mainsail.config ?? [], screen)).toBe('Port 80 is already used by Fluidd. Pick another port.')
  })

  it('refuses a port another member on the screen shows, naming that member', () => {
    const screen = { members: [mainsail, camera], values: { mainsail: { MAINSAIL_PORT: '82' }, camera: { CAMERA_PORT: '82' } }, installedHolders }

    expect(batchPortError(englishText, mainsail, mainsail.config ?? [], screen)).toBe('Port 82 is already used by Camera. Pick another port.')
  })

  it('lets an installed web UI being updated keep the port it holds', () => {
    const screen = { members: [fluidd], values: { fluidd: { FLUIDD_PORT: '80' } }, installedHolders }

    expect(batchPortError(englishText, fluidd, fluidd.config ?? [], screen)).toBeNull()
  })

  it('accepts a free port', () => {
    const screen = { members: [mainsail, camera], values: { mainsail: { MAINSAIL_PORT: '81' }, camera: { CAMERA_PORT: '82' } }, installedHolders }

    expect(batchPortError(englishText, mainsail, mainsail.config ?? [], screen)).toBeNull()
  })

  it('says a port kept for the printer is refused before asking who holds it', () => {
    const screen = { members: [mainsail], values: { mainsail: { MAINSAIL_PORT: '7125' } }, installedHolders }

    expect(batchPortError(englishText, mainsail, mainsail.config ?? [], screen)).toBe('Port 7125 is kept for the printer itself and cannot be used.')
  })

  it('has nothing to say about a member with no web port', () => {
    const spoolman = makePlugin({ id: 'spoolman', config: [{ key: 'SERVER', label: 'Server', type: 'text', scope: 'global' }] })
    const screen = { members: [spoolman], values: { spoolman: { SERVER: 'x' } }, installedHolders }

    expect(batchPortError(englishText, spoolman, spoolman.config ?? [], screen)).toBeNull()
  })
})
