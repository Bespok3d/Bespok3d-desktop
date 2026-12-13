// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Plugin, Printer } from '../../data/types'
import type { ChannelPrefs } from '../common/hooks/useChannelPrefs'
import { makePlugin, makePrinter, makeSource } from '../../test/fixtures'

export const REGISTRY_URL = 'github:Bespok3d/main-index/index.json'

// A catalog plugin whose newest build is on the stable channel.
export function pluginAt(id: string, version: string): Plugin {
  return makePlugin({ id, name: id, title: id.toUpperCase(), version, sources: [makeSource({ registryUrl: REGISTRY_URL, version })] })
}

// A managed printer running the given plugins at the given versions.
export function printerRunning(versions: Record<string, string>, overrides: Partial<Printer> = {}): Printer {
  return makePrinter({ installedIds: Object.keys(versions), installedVersions: versions, ...overrides })
}

export const ALL_CHANNELS: Pick<ChannelPrefs, 'primary' | 'disabledChannels' | 'prefs' | 'ceilingFor'> = { primary: 'rc', disabledChannels: [], prefs: {}, ceilingFor: () => 'rc' }
