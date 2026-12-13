// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { batchInstallable, installablePlugins, membersWithMissingDeps, pluginsWithSettings, initialBatchValues, capturedFields, buildInstallSpecs, batchStartingValues, editedCapturedValues, unambiguousCapturedValues } from './batch-install'
import { makePlugin } from '../../../test/fixtures'

describe('batchInstallable', () => {
  it('excludes installed and deactivated plugins, keeps the rest', () => {
    const spoolman = makePlugin({ id: 'spoolman' })
    expect(batchInstallable(spoolman, [], [])).toBe(true)
    expect(batchInstallable(spoolman, ['spoolman'], [])).toBe(false)
    expect(batchInstallable(spoolman, [], ['spoolman'])).toBe(false)
  })

  it('installablePlugins filters the catalog by the same rule', () => {
    const plugins = [makePlugin({ id: 'a' }), makePlugin({ id: 'b' }), makePlugin({ id: 'c' })]
    expect(installablePlugins(plugins, ['a'], ['c']).map((entry) => entry.id)).toEqual(['b'])
  })
})

describe('membersWithMissingDeps', () => {
  it('adds each dependency the printer lacks as a member of its own, and leaves out the installed ones', () => {
    const plugins = [
      makePlugin({ id: 'leaf', deps: ['core', 'base'] }),
      makePlugin({ id: 'core' }),
      makePlugin({ id: 'base' }),
      makePlugin({ id: 'unpicked' }),
    ]

    expect(membersWithMissingDeps(plugins, ['leaf'], ['base']).map((member) => member.id)).toEqual(['leaf', 'core'])
  })
})

describe('pluginsWithSettings', () => {
  const spoolman = makePlugin({ id: 'spoolman', config: [{ key: 'SPOOLMAN_SERVER', label: 'Server', type: 'text', scope: 'global', required: true }] })
  const cpuTemp = makePlugin({ id: 'cpu-temp' })

  it('flags a plugin whose required field has no saved value or default', () => {
    expect(pluginsWithSettings([spoolman, cpuTemp]).map((entry) => entry.id)).toEqual(['spoolman'])
  })

  it('shows the required step even when a value was saved', () => {
    expect(pluginsWithSettings([spoolman])).toEqual([spoolman])
  })

  it('shows a required field with a usable default', () => {
    const withDefault = makePlugin({ id: 'mainsail', config: [{ key: 'PORT', label: 'Port', type: 'text', scope: 'global', required: true, default: '81' }] })
    expect(pluginsWithSettings([withDefault])).toEqual([withDefault])
  })

  it('shows a plugin whose settings all have defaults, the way a single install shows its form', () => {
    const optional = makePlugin({ id: 'optional', config: [{ key: 'NOTE', label: 'Note', type: 'text', scope: 'global', default: 'hello' }] })
    expect(pluginsWithSettings([optional])).toEqual([optional])
  })

  it('asks for a locked setting too, which the plugin locks only once the printer holds it', () => {
    const fixed = makePlugin({ id: 'fixed', config: [{ key: 'MODE', label: 'Mode', type: 'text', scope: 'global', userEditable: false }] })
    expect(pluginsWithSettings([fixed])).toEqual([fixed])
  })
})

describe('captured plugin values', () => {
  it('sends each plugin only its own value when field keys match', () => {
    const plugins = [
      makePlugin({ id: 'first', config: [{ key: 'SERVER', label: 'Server', type: 'text', scope: 'global', required: true }] }),
      makePlugin({ id: 'second', config: [{ key: 'SERVER', label: 'Server', type: 'text', scope: 'global', required: true }] }),
    ]
    const captured = { first: { SERVER: 'first.local' }, second: { SERVER: 'second.local' } }
    expect(buildInstallSpecs(plugins, ['first', 'second'], [], {}, captured).map((spec) => spec.vars))
      .toEqual([{ SERVER: 'first.local' }, { SERVER: 'second.local' }])
    expect(unambiguousCapturedValues(captured)).toEqual({})
  })
})

describe('editedCapturedValues', () => {
  it('keeps only the values the user changed from the ones the screen started with', () => {
    const captured = { reader: { HOST: 'shelf.local', POLL: '5' } }
    expect(editedCapturedValues(captured, { reader: { HOST: 'reader.local', POLL: '5' } })).toEqual({ reader: { HOST: 'shelf.local' } })
  })
})

describe('initialBatchValues', () => {
  it('pre-fills every field across the plugins, saved value winning over default', () => {
    const plugins = [
      makePlugin({ id: 'spoolman', config: [{ key: 'SERVER', label: 'Server', type: 'text', scope: 'global', required: true, default: 'localhost' }] }),
      makePlugin({ id: 'auth', config: [{ key: 'FORCE', label: 'Force', type: 'text', scope: 'global', required: true, default: 'false' }] }),
    ]
    expect(initialBatchValues(plugins, { SERVER: 'printer.local' })).toEqual({ spoolman: { SERVER: 'printer.local' }, auth: { FORCE: 'false' } })
  })

  it('pre-fills only the fields an update shows', () => {
    const notifyUrl = { key: 'NOTIFY_URL', label: 'Notify', type: 'url' as const, scope: 'global' as const, default: 'http://x' }
    const notify = makePlugin({ id: 'notify', config: [{ key: 'TOKEN', label: 'Token', type: 'text', scope: 'global', required: true }, notifyUrl] })

    expect(initialBatchValues([notify], {}, { notify: { TOKEN: 'kept' } }, { notify: [notifyUrl] })).toEqual({ notify: { NOTIFY_URL: 'http://x' } })
  })
})

describe('capturedFields', () => {
  it('uses the fields an update shows when given, every setting otherwise, a locked one too', () => {
    const optional = { key: 'OPT', label: 'Opt', type: 'text' as const, scope: 'global' as const }
    const required = { ...optional, key: 'REQ', required: true }
    const fixed = { ...optional, key: 'FIXED', userEditable: false }
    const plugin = makePlugin({ id: 'leaf', config: [required, optional, fixed] })

    expect(capturedFields(plugin).map((field) => field.key)).toEqual(['REQ', 'OPT', 'FIXED'])
    expect(capturedFields(plugin, { leaf: [optional] }).map((field) => field.key)).toEqual(['OPT'])
  })
})

describe('batchStartingValues', () => {
  it('starts each web UI of the batch on its own free port, the one the install will use', () => {
    const portField = { key: 'PORT', label: 'Port', type: 'http-port' as const, scope: 'global' as const, default: '80' }
    const first = makePlugin({ id: 'first', config: [portField] })
    const second = makePlugin({ id: 'second', config: [{ ...portField, key: 'SECOND_PORT' }] })
    const context = { catalogPlugins: [first, second], installedIds: [], savedVars: {}, printerId: 'printer-1', printActive: false, blockedActions: [] }

    const starting = batchStartingValues(['first', 'second'], context)
    expect(starting.first.PORT).not.toBe(starting.second.SECOND_PORT)
    expect(buildInstallSpecs(context.catalogPlugins, ['first', 'second'], [], {}, starting).map((spec) => spec.vars)).toEqual([starting.first, starting.second])
  })
})

describe('buildInstallSpecs', () => {
  it('emits one spec per selected plugin with its config values and missing deps', () => {
    const plugins = [
      makePlugin({ id: 'leaf', deps: ['core'], config: [{ key: 'OPT', label: 'Opt', type: 'text', scope: 'global', default: 'd' }] }),
      makePlugin({ id: 'core' }),
      makePlugin({ id: 'unpicked' }),
    ]
    const specs = buildInstallSpecs(plugins, ['leaf'], [], {})
    expect(specs).toEqual([{ pluginId: 'leaf', vars: { OPT: 'd' }, depIds: ['core'] }])
  })

  it('drops an already-installed dependency from the spec', () => {
    const plugins = [makePlugin({ id: 'leaf', deps: ['core'] }), makePlugin({ id: 'core' })]
    expect(buildInstallSpecs(plugins, ['leaf'], ['core'], {})).toEqual([{ pluginId: 'leaf', vars: {}, depIds: [] }])
  })

  function webUi(id: string) {
    return makePlugin({ id, config: [{ key: `${id.toUpperCase()}_PORT`, label: 'Port', type: 'http-port', scope: 'global', default: '80' }] })
  }

  it('gives each web UI installed in one go a port of its own', () => {
    const plugins = [webUi('mainsail'), webUi('fluidd')]
    const specs = buildInstallSpecs(plugins, ['mainsail', 'fluidd'], [], {})
    expect(specs.map((spec) => spec.vars)).toEqual([{ MAINSAIL_PORT: '80' }, { FLUIDD_PORT: '81' }])
  })

  it('starts a batch member above the port an installed web UI already holds', () => {
    const plugins = [webUi('mainsail'), webUi('fluidd')]
    const specs = buildInstallSpecs(plugins, ['fluidd'], ['mainsail'], { MAINSAIL_PORT: '80' })
    expect(specs[0].vars).toEqual({ FLUIDD_PORT: '81' })
  })
})
