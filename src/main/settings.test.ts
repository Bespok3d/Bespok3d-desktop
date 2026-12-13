// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const userDataDir = mkdtempSync(join(tmpdir(), 'b3-settings-'))
vi.mock('electron', () => ({ app: { getPath: () => userDataDir } }))

import { loadSettings, saveSettings, setSourceEnabled, setChannelEnabled } from './settings'

const OFFICIAL = 'github:Bespok3d/main-index/index.json'
const OTHER = 'github:other/repo/index.json'

function writeOlderSettings(stored: object) {
  writeFileSync(join(userDataDir, 'settings.json'), JSON.stringify(stored))
}

beforeEach(() => {
  rmSync(join(userDataDir, 'settings.json'), { force: true })
})

describe('setSourceEnabled', () => {
  it('switches a source off then back on, returning disabledSources to the baseline', () => {
    setSourceEnabled(OTHER, false)
    expect(loadSettings().disabledSources).toEqual([OTHER])
    setSourceEnabled(OTHER, true)
    expect(loadSettings().disabledSources ?? []).toEqual([])
  })

  it('accumulates independent disables so toggling one never drops the other', () => {
    setSourceEnabled(OFFICIAL, false)
    setSourceEnabled(OTHER, false)
    expect(loadSettings().disabledSources).toEqual([OFFICIAL, OTHER])
    setSourceEnabled(OFFICIAL, true)
    expect(loadSettings().disabledSources).toEqual([OTHER])
  })

  it('is idempotent when a source is disabled twice (no duplicate entry)', () => {
    setSourceEnabled(OTHER, false)
    setSourceEnabled(OTHER, false)
    expect(loadSettings().disabledSources).toEqual([OTHER])
  })

  it('re-enabling a source that was never disabled is a no-op', () => {
    setSourceEnabled(OTHER, true)
    expect(loadSettings().disabledSources ?? []).toEqual([])
  })

  // The cache-reuse cycle (registry-cache.json keyed by url) relies on a toggle leaving every OTHER
  // setting untouched: re-enabling restores the exact prior disabledSources set, so loadCatalog
  // resolves the same url and the url-keyed HTTP cache still applies. Pin that a toggle is surgical.
  it('preserves unrelated settings across a source toggle', () => {
    saveSettings({ primaryReleaseChannel: 'rc', pgpEnabled: true })
    setSourceEnabled(OTHER, false)
    const after = loadSettings()
    expect(after.primaryReleaseChannel).toBe('rc')
    expect(after.pgpEnabled).toBe(true)
    setSourceEnabled(OTHER, true)
    const restored = loadSettings()
    expect(restored.primaryReleaseChannel).toBe('rc')
    expect(restored.pgpEnabled).toBe(true)
  })
})

describe('setChannelEnabled', () => {
  it('starts with Testing and Experiment switched off, so RC, Stable and LTS are on', () => {
    expect(loadSettings().primaryReleaseChannel).toBe('rc')
    expect(loadSettings().disabledChannels).toEqual(['testing', 'experiment'])
  })

  it('keeps an older install\'s own default channel on when it has never switched a channel', () => {
    writeOlderSettings({ primaryReleaseChannel: 'testing' })
    expect(loadSettings().disabledChannels).toEqual(['experiment'])
    writeOlderSettings({ primaryReleaseChannel: 'experiment' })
    expect(loadSettings().disabledChannels).toEqual([])
  })

  it('switches a default-off channel on then back off', () => {
    setChannelEnabled('testing', true)
    expect(loadSettings().disabledChannels).toEqual(['experiment'])
    setChannelEnabled('testing', false)
    expect(loadSettings().disabledChannels).toEqual(['experiment', 'testing'])
  })

  it('accumulates independent channel opt-outs without dropping the other', () => {
    setChannelEnabled('rc', false)
    expect(loadSettings().disabledChannels).toEqual(['testing', 'experiment', 'rc'])
    setChannelEnabled('experiment', true)
    expect(loadSettings().disabledChannels).toEqual(['testing', 'rc'])
  })

  it('leaves the primary channel scalar untouched when a channel is toggled', () => {
    saveSettings({ primaryReleaseChannel: 'lts' })
    setChannelEnabled('experiment', false)
    expect(loadSettings().primaryReleaseChannel).toBe('lts')
  })
})

describe('notification defaults', () => {
  it('turns every notification on until the user switches one off', () => {
    expect(loadSettings().notifications).toEqual({ channelUpdates: true, newPlugins: true, updateAvailable: true, autoUpdateDone: true })
  })

  it('leaves the auto-update list and the known plugin list unset on a fresh install', () => {
    expect(loadSettings().autoUpdatePlugins).toBeUndefined()
    expect(loadSettings().knownPluginIds).toBeUndefined()
  })
})

describe('the first-run channels question on an unattended run', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('is still to be asked on a person\'s run', () => {
    vi.stubEnv('B3D_AUTOMATED_RUN', '')
    expect(loadSettings().channelsIntroSeen).toBeUndefined()
  })

  it('counts as seen on an unattended run, so its window never opens', () => {
    vi.stubEnv('B3D_AUTOMATED_RUN', '1')
    expect(loadSettings().channelsIntroSeen).toBe(true)
  })

  it('keeps a stored answer over the unattended default', () => {
    vi.stubEnv('B3D_AUTOMATED_RUN', '1')
    saveSettings({ channelsIntroSeen: false })
    expect(loadSettings().channelsIntroSeen).toBe(false)
  })

  it('never saves the unattended default, so a person later using the same profile is still asked', () => {
    vi.stubEnv('B3D_AUTOMATED_RUN', '1')
    saveSettings({ workbenchLayout: 'B' })
    vi.stubEnv('B3D_AUTOMATED_RUN', '')
    expect(loadSettings().channelsIntroSeen).toBeUndefined()
  })
})
