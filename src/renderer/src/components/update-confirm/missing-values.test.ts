// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { makePlugin, makeSource } from '../../test/fixtures'
import type { PluginConfigField } from '../../data/types'
import type { UpdateAllPlan } from '../plugin-store/migrations'
import { planSpecs } from '../plugin-store/migrations'
import { batchPlugins, heldValuesOf, knownPluginValues, newOptionalByPlugin, planWithCapturedValues, planWithDependencySpecs, printerValuesOf, sentPluginValues, shownSettings, pluginsToAskThePrinter } from './missing-values'
import type { PrinterAnswers } from './missing-values'
import { settingFields } from '../../data/setting-fields'
import { declaredDefaults } from '../../../../main/store/declared-defaults'
import type { MergedEntry } from '../../../../main/registry/model'

const FREEZE_RECOVERY: PluginConfigField = { key: 'CAMERA_FREEZE_RECOVERY', label: 'Freeze recovery', type: 'text', scope: 'printer', required: true }
const CAMERA = makePlugin({ id: 'camera', config: [FREEZE_RECOVERY] })
const CAMERA_WITH_DEFAULT = makePlugin({ id: 'camera', config: [{ ...FREEZE_RECOVERY, default: '1' }] })
const TESTING_URL = 'github:example/testing-index/index.json'
const CAMERA_TWO_BUILDS = makePlugin({
  id: 'camera', config: [],
  sources: [makeSource({ config: [] }), makeSource({ registryUrl: TESTING_URL, channel: 'testing', config: [FREEZE_RECOVERY] })],
})

function planOf(updates: PluginUpdateSpec[], arrivingSpecs: PluginUpdateSpec[] = []): UpdateAllPlan {
  const migrations = arrivingSpecs.length === 0 ? [] : [{ arrivingSpecs }] as unknown as UpdateAllPlan['migrations']

  return { updates, migrations }
}

// The values step's pick, the way values-capture makes it.
function shownFor(specs: PluginUpdateSpec[], catalogPlugins: ReturnType<typeof makePlugin>[], printerAnswers: PrinterAnswers) {
  const plugins = batchPlugins(specs, catalogPlugins)
  const sent = sentPluginValues(specs, plugins, printerValuesOf(printerAnswers))

  return shownSettings(plugins, sent, heldValuesOf(printerAnswers))
}

function missingFor(specs: PluginUpdateSpec[], catalogPlugins: ReturnType<typeof makePlugin>[], printerAnswers: PrinterAnswers) {
  return Object.keys(shownFor(specs, catalogPlugins, printerAnswers))
}

function shownKeysFor(specs: PluginUpdateSpec[], catalogPlugins: ReturnType<typeof makePlugin>[], printerAnswers: PrinterAnswers): Record<string, string[]> {
  const shown = shownFor(specs, catalogPlugins, printerAnswers)

  return Object.fromEntries(Object.entries(shown).map(([pluginId, fields]) => [pluginId, fields.map((field) => field.key)]))
}

describe('the values an Update all still needs', () => {
  it('names a plugin whose required setting has no value anywhere', () => {
    expect(missingFor([{ pluginId: 'camera', vars: {} }], [CAMERA], { camera: {} })).toEqual(['camera'])
  })

  it('takes the value the printer already runs', () => {
    expect(missingFor([{ pluginId: 'camera', vars: {} }], [CAMERA], { camera: { CAMERA_FREEZE_RECOVERY: '1' } })).toEqual([])
  })

  it('counts a blank value as missing', () => {
    expect(missingFor([{ pluginId: 'camera', vars: { CAMERA_FREEZE_RECOVERY: '  ' } }], [CAMERA], { camera: {} })).toEqual(['camera'])
  })

  it('reads the settings of the build the batch installs', () => {
    expect(missingFor([{ pluginId: 'camera', sourceUrl: TESTING_URL, channel: 'testing' }], [CAMERA_TWO_BUILDS], { camera: {} })).toEqual(['camera'])
    expect(missingFor([{ pluginId: 'camera' }], [CAMERA_TWO_BUILDS], { camera: {} })).toEqual([])
  })

  it('asks the printer about plugins with settings, and those the batch gives no required value for', () => {
    const plugins = [CAMERA, makePlugin({ id: 'light', config: [{ ...FREEZE_RECOVERY, key: 'LIGHT_PIN' }] }), makePlugin({ id: 'plain' })]
    const specs = [{ pluginId: 'camera', vars: { CAMERA_FREEZE_RECOVERY: '1' } }, { pluginId: 'light' }, { pluginId: 'plain' }]

    expect(pluginsToAskThePrinter(specs, batchPlugins(specs, plugins))).toEqual(['camera', 'light'])
  })

  it('checks the plugins arriving with a set too', () => {
    const plan = planOf([], [{ pluginId: 'camera' }])

    expect(planSpecs(plan)).toEqual([{ pluginId: 'camera' }])
  })

  it('puts the given values in the updates and the arriving plugins', () => {
    const plan = planOf([{ pluginId: 'camera', vars: { OTHER: 'kept' } }], [{ pluginId: 'camera' }])
    const captured = { camera: { CAMERA_FREEZE_RECOVERY: '1' } }
    const filled = planWithCapturedValues(plan, captured, captured)

    expect(planSpecs(filled)).toEqual([
      { pluginId: 'camera', vars: { OTHER: 'kept', CAMERA_FREEZE_RECOVERY: '1' } },
      { pluginId: 'camera', vars: { CAMERA_FREEZE_RECOVERY: '1' } },
    ])
  })
})

describe('a required setting that comes with a default', () => {
  it('takes the default of a required setting, as main sends it, from a printer that gave no values', () => {
    const plugins = batchPlugins([{ pluginId: 'camera' }], [CAMERA_WITH_DEFAULT])
    expect(shownSettings(plugins, sentPluginValues([{ pluginId: 'camera' }], plugins, { camera: {} }), {})).toEqual({})
  })

  it('asks for a required setting whose default is null, which main sends as an empty value', () => {
    const plugins = batchPlugins([{ pluginId: 'camera' }], [makePlugin({ id: 'camera', config: [{ ...FREEZE_RECOVERY, default: null as unknown as string }] })])
    expect(Object.keys(shownSettings(plugins, sentPluginValues([{ pluginId: 'camera' }], plugins, { camera: {} }), {}))).toEqual(['camera'])
  })
})

// The values step reads the defaults from the form's fields, and main from the catalog entry; both must
// come to the same values, or the step skips a setting main does not fill.
describe('the defaults the values step counts on', () => {
  it('are the ones main sends for the same catalog entry', () => {
    const config = [
      { key: 'IDLE_TIMEOUT_SECONDS', label: 'Idle timeout', type: 'number' as const, default: 7200 as unknown as string },
      { key: 'PORT', label: 'Port', type: 'text' as const, default: '80' },
      { key: 'BEEP', label: 'Beep', type: 'toggle' as const, default: true as unknown as string },
      { key: 'TOPIC', label: 'Topic', type: 'text' as const },
    ]
    const variables = [{ name: 'IDLE_TIMEOUT_SECONDS', required: true }, { name: 'PORT', default: 8080 }]
    const entry = { name: 'camera', version: '0.1.0', trust: 'project', signer: null, registry_url: '/registry/index.json', config, requires: { variables } } as unknown as MergedEntry
    const plugins = batchPlugins([{ pluginId: 'camera' }], [makePlugin({ id: 'camera', config: settingFields(config, variables) })])

    expect(sentPluginValues([{ pluginId: 'camera' }], plugins, { camera: {} }).camera).toEqual(declaredDefaults(entry, ''))
  })
})

describe('a printer that gives no values', () => {
  // Before, the question was skipped: the plugin went out without a setting it requires and was refused.
  it('still asks for a required setting when the printer would not answer', () => {
    expect(shownKeysFor([{ pluginId: 'camera' }], [CAMERA], { camera: 'unreadable' })).toEqual({ camera: ['CAMERA_FREEZE_RECOVERY'] })
  })

  it('takes the default of a required setting when an older printer has no answer for it, as main does', () => {
    expect(missingFor([{ pluginId: 'camera' }], [CAMERA_WITH_DEFAULT], { camera: null })).toEqual([])
  })
})

// A setting its plugin locks is asked for until the printer holds a value for it, and never after.
describe('a locked setting on the Update values step', () => {
  const lockedMode: PluginConfigField = { key: 'MODE', label: 'Mode', type: 'text', scope: 'global', required: true, userEditable: false }

  it('shows a locked setting the printer has never held', () => {
    const camera = makePlugin({ id: 'camera', config: [lockedMode] })

    expect(shownKeysFor([{ pluginId: 'camera' }], [camera], { camera: {} })).toEqual({ camera: ['MODE'] })
  })

  it('leaves out a locked setting the printer holds, even when another required one lacks a value', () => {
    const camera = makePlugin({ id: 'camera', config: [FREEZE_RECOVERY, lockedMode] })

    expect(shownKeysFor([{ pluginId: 'camera' }], [camera], { camera: { MODE: 'fast' } })).toEqual({ camera: ['CAMERA_FREEZE_RECOVERY'] })
  })
})

describe('the settings a newer version added', () => {
  const NOTIFY_URL: PluginConfigField = { key: 'NOTIFY_URL', label: 'Notify URL', type: 'url', scope: 'global', default: 'http://notify.local' }
  const OPTIONAL_NEW = makePlugin({ id: 'camera', config: [{ ...FREEZE_RECOVERY, required: false }, NOTIFY_URL] })

  it('shows a setting the printer has never held, optional too', () => {
    expect(shownKeysFor([{ pluginId: 'camera' }], [OPTIONAL_NEW], { camera: { CAMERA_FREEZE_RECOVERY: '1' } })).toEqual({ camera: ['NOTIFY_URL'] })
  })

  it('keeps the value the printer runs for a setting it already held', () => {
    const specs = [{ pluginId: 'camera' }]
    const plugins = batchPlugins(specs, [OPTIONAL_NEW])

    expect(knownPluginValues(specs, plugins, { camera: { CAMERA_FREEZE_RECOVERY: '1' } }).camera).toEqual({ CAMERA_FREEZE_RECOVERY: '1' })
  })

  it('shows nothing when the printer already holds every setting', () => {
    expect(shownKeysFor([{ pluginId: 'camera' }], [OPTIONAL_NEW], { camera: { CAMERA_FREEZE_RECOVERY: '1', NOTIFY_URL: '' } })).toEqual({})
  })

  it('counts no setting new when the printer did not answer', () => {
    expect(shownKeysFor([{ pluginId: 'camera' }], [OPTIONAL_NEW], { camera: 'unreadable' })).toEqual({})
  })

  it('counts no setting new when the printer had no answer for it, as an older daemon', () => {
    const plugins = batchPlugins([{ pluginId: 'camera' }], [OPTIONAL_NEW])

    expect(shownSettings(plugins, { camera: { CAMERA_FREEZE_RECOVERY: '1' } }, {})).toEqual({})
  })

  it('leaves out an optional setting with no default, which the printer keeps only when typed', () => {
    const noDefault = makePlugin({ id: 'camera', config: [{ ...NOTIFY_URL, default: undefined }] })

    expect(shownKeysFor([{ pluginId: 'camera' }], [noDefault], { camera: {} })).toEqual({})
  })

  it('names the new optional settings for the good news note, not the required ones', () => {
    const newRequired: PluginConfigField = { ...FREEZE_RECOVERY, key: 'NEW_REQUIRED', default: '1' }
    const updated = makePlugin({ id: 'camera', config: [FREEZE_RECOVERY, newRequired, NOTIFY_URL] })
    const newOptional = newOptionalByPlugin([updated], { camera: { CAMERA_FREEZE_RECOVERY: '1' } })

    expect(newOptional.camera.map((field) => field.key)).toEqual(['NOTIFY_URL'])
  })

  it('names no plugin whose update brings no new optional setting', () => {
    expect(newOptionalByPlugin([OPTIONAL_NEW], { camera: { CAMERA_FREEZE_RECOVERY: '1', NOTIFY_URL: '' } })).toEqual({})
  })
})

describe('a plugin switch and the values typed for it', () => {
  const SWITCH_TO_NEW = { migratingPluginId: 'old-camera', comingOffThePrinter: true, arrivingSpecs: [{ pluginId: 'camera' }], settingsToCarry: { camera: ['CAMERA_FREEZE_RECOVERY', 'OTHER'] } }

  it('no longer carries a setting the user typed, so the switch cannot replace it with the leaving value', () => {
    const captured = { camera: { CAMERA_FREEZE_RECOVERY: 'typed', OTHER: 'as shown' } }
    const filled = planWithCapturedValues({ updates: [], migrations: [SWITCH_TO_NEW] }, captured, { camera: { CAMERA_FREEZE_RECOVERY: 'typed' } })

    expect(filled.migrations[0]?.settingsToCarry).toEqual({ camera: ['OTHER'] })
  })
})

describe('the dependencies a batch brings along', () => {
  const SWITCH = { migratingPluginId: 'old-camera', comingOffThePrinter: true, settingsToCarry: undefined }

  it('sends a dependency of an update as its own plugin first, so its settings can be asked', () => {
    const plan = planWithDependencySpecs({ updates: [{ pluginId: 'camera', depIds: ['spoolman'], channel: 'testing' }], migrations: [] })

    expect(plan.updates).toEqual([{ pluginId: 'spoolman', channel: 'testing' }, { pluginId: 'camera', depIds: ['spoolman'], channel: 'testing' }])
  })

  it('sends a dependency of a plugin taking over as its own plugin first', () => {
    const plan = planWithDependencySpecs({ updates: [], migrations: [{ ...SWITCH, arrivingSpecs: [{ pluginId: 'camera', depIds: ['spoolman'] }] }] })

    expect(plan.migrations[0]?.arrivingSpecs).toEqual([{ pluginId: 'spoolman' }, { pluginId: 'camera', depIds: ['spoolman'] }])
  })

  it('sends a dependency once, and not when the batch already sends it', () => {
    const plan = planWithDependencySpecs({
      updates: [{ pluginId: 'camera', depIds: ['spoolman', 'moonraker-api'] }, { pluginId: 'moonraker-api' }],
      migrations: [{ ...SWITCH, comingOffThePrinter: false, arrivingSpecs: [{ pluginId: 'webcam', depIds: ['spoolman'] }] }],
    })

    expect(planSpecs(plan).map((spec) => spec.pluginId)).toEqual(['spoolman', 'camera', 'moonraker-api', 'webcam'])
  })

  it('sends a shared dependency with the plugins replacing a retired one, because they install before the updates', () => {
    const plan = planWithDependencySpecs({
      updates: [{ pluginId: 'camera', depIds: ['spoolman'] }],
      migrations: [{ ...SWITCH, arrivingSpecs: [{ pluginId: 'webcam', depIds: ['spoolman'] }] }],
    })

    expect(plan.migrations[0]?.arrivingSpecs.map((spec) => spec.pluginId)).toEqual(['spoolman', 'webcam'])
    expect(plan.updates.map((spec) => spec.pluginId)).toEqual(['camera'])
  })
})
