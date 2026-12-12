// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import type { PluginConfigField } from './plugin-config'
import { settingLabels } from './plugin-config'

const serverField: PluginConfigField = { key: 'SPOOLMAN_SERVER', label: 'Server', type: 'text', scope: 'printer' }

describe('settingLabels', () => {
  it('names each setting by its form label, keeping a name the form has no field for', () => {
    expect(settingLabels([serverField], ['SPOOLMAN_SERVER', 'API_KEY'])).toBe('Server, API_KEY')
  })

  it('keeps every name when the plugin has no form at all', () => {
    expect(settingLabels(undefined, ['SPOOLMAN_SERVER'])).toBe('SPOOLMAN_SERVER')
  })
})
