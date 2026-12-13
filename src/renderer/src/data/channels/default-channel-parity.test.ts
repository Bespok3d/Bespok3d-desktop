// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The drift guard over the two default channels: main saves its DEFAULT_PRIMARY_CHANNEL on a new
// install, and the renderer shows its own copy until the settings have loaded. Main and renderer share
// no code, so each writes the value; this fails if they disagree, which would flash the wrong channels.
import { describe, it, expect, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => '' } }))

import { DEFAULT_PRIMARY_CHANNEL as MAIN_DEFAULT } from '../../../../main/settings'
import { DEFAULT_PRIMARY_CHANNEL } from './index'

describe('default primary channel', () => {
  it('is the same in main and in the renderer', () => {
    expect(DEFAULT_PRIMARY_CHANNEL).toBe(MAIN_DEFAULT)
  })
})
