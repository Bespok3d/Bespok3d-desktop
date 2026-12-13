// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import {
  addressFieldError,
  addressFieldWebAddress,
  cleanServiceAddress,
  configAddressError,
  pluginPortValue,
  serviceAddress,
  serviceAddressError,
  serviceWebAddress,
  tidiedAddress,
} from './address'
import { withExplicitScope } from './plugin-config'
import { settingFields } from './setting-fields'
import type { PluginConfigField } from './types'

describe('serviceAddress', () => {
  it('reads the host and port out of a pasted browser link', () => {
    expect(serviceAddress('http://192.168.1.50:8000/spoolman/')).toEqual({ host: '192.168.1.50', port: 8000 })
  })

  it('keeps 443 for an https link that never wrote its port', () => {
    expect(serviceAddress('https://spoolman.example')).toEqual({ host: 'spoolman.example', port: 443 })
  })

  it('reads a bare host as the plain web port', () => {
    expect(serviceAddress('spoolman.example')).toEqual({ host: 'spoolman.example', port: 80 })
  })

  it('reads a bracketed IPv6 address with a port', () => {
    expect(serviceAddress('[fd00::1]:7912')).toEqual({ host: '[fd00::1]', port: 7912 })
  })

  it('reports nothing for a value that is not an address at all', () => {
    expect(serviceAddress('not an address')).toBeNull()
  })
})

describe('serviceWebAddress', () => {
  it('asks a bare host on the plain web port', () => {
    expect(serviceWebAddress('192.0.2.50')).toBe('http://192.0.2.50:80')
  })

  it('keeps the port that was typed', () => {
    expect(serviceWebAddress('192.0.2.50:8000')).toBe('http://192.0.2.50:8000')
  })

  it('asks the secure web port over https', () => {
    expect(serviceWebAddress('panda.example:443')).toBe('https://panda.example:443')
  })

  it('keeps the brackets an IPv6 address needs inside a web address', () => {
    expect(serviceWebAddress('[fd00::1]:7912')).toBe('http://[fd00::1]:7912')
  })

  it('reports nothing for a value that is not an address at all', () => {
    expect(serviceWebAddress('not an address')).toBeNull()
  })
})

describe('cleanServiceAddress', () => {
  it('turns what people actually paste into what the plugin asks for', () => {
    expect(cleanServiceAddress('  http://192.168.1.50:8000/spoolman/  ')).toBe('192.168.1.50:8000')
  })

  it('drops the plain web port because a bare host already means it', () => {
    expect(cleanServiceAddress('http://spoolman.example/')).toBe('spoolman.example')
  })

  it('keeps a value it cannot read, so typing is never thrown away', () => {
    expect(cleanServiceAddress('  not an address  ')).toBe('not an address')
  })
})

describe('serviceAddressError', () => {
  it('says nothing about an empty field, which the required flag owns', () => {
    expect(serviceAddressError('   ')).toBeNull()
  })

  it('names an unusable address', () => {
    expect(serviceAddressError('not an address')).toBe('store.address_unusable')
  })
})

describe('configAddressError', () => {
  const fields: PluginConfigField[] = [
    { key: 'SPOOLMAN_SERVER', label: 'Server', type: 'address', scope: 'global' },
    { key: 'NOTE', label: 'Note', type: 'text', scope: 'global' },
  ]

  it('finds the unusable address in a filled-in form', () => {
    expect(configAddressError(fields, { SPOOLMAN_SERVER: 'not an address', NOTE: 'also not' }))
      .toBe('store.address_unusable')
  })

  it('passes a form whose address is usable', () => {
    expect(configAddressError(fields, { SPOOLMAN_SERVER: '192.168.1.50:8000' })).toBeNull()
  })
})

describe('withExplicitScope', () => {
  it('marks a server field as an address, since published manifests only ever say text', () => {
    const field = withExplicitScope({ key: 'SPOOLMAN_SERVER', label: 'Server', type: 'text' })

    expect(field.type).toBe('address')
  })

  it('leaves a whole-URL field alone, because cleaning an Apprise URL would break it', () => {
    const field = withExplicitScope({ key: 'APPRISE_URL', label: 'Apprise URL', type: 'text' })

    expect(field.type).toBe('text')
  })
})

// The Panda Breath manifest as published: the host and the port are two settings, and the plugin
// joins them itself.
const pandaBreathConfig = settingFields([
  { key: 'PANDA_HOST', label: 'Host', type: 'text', default: 'PandaBreath.local' },
  { key: 'PANDA_PORT', label: 'Port', type: 'number', default: '80' },
], undefined) ?? []
const pandaHost = pandaBreathConfig[0]
const spoolmanServer = withExplicitScope({ key: 'SPOOLMAN_SERVER', label: 'Server', type: 'text' })

describe('settingFields address fields', () => {
  it('pairs a host field with the port setting beside it', () => {
    expect(pandaHost.portSetting).toEqual({ key: 'PANDA_PORT', default: '80' })
  })

  it('leaves an address with no port setting beside it unpaired', () => {
    const [server] = settingFields([{ key: 'SPOOLMAN_SERVER', label: 'Server', type: 'text' }], undefined) ?? []

    expect(server.portSetting).toBeUndefined()
  })

  it('pairs a host field with a port the plugin declares only among its variables', () => {
    const [hostField] = settingFields([
      { key: 'PANDA_HOST', label: 'Host', type: 'text' },
    ], [{ name: 'PANDA_PORT', default: 8080 }]) ?? []

    expect(hostField.portSetting).toEqual({ key: 'PANDA_PORT', default: '8080' })
    expect(addressFieldWebAddress(hostField, '192.168.1.50', pluginPortValue(hostField, {}))).toBe('http://192.168.1.50:8080')
  })
})

describe('addressFieldError', () => {
  it('turns down a port typed in a host field whose plugin keeps the port in its own setting', () => {
    expect(addressFieldError(pandaHost, '192.168.1.50:8080')).toBe('store.address_port_has_own_setting')
  })

  it('turns down a secure link there too, since it means port 443', () => {
    expect(addressFieldError(pandaHost, 'https://192.168.1.50')).toBe('store.address_port_has_own_setting')
  })

  it('turns down the plain web port and a pasted link too, since the plugin writes the host as typed', () => {
    expect(addressFieldError(pandaHost, '192.168.1.50:80')).toBe('store.address_port_has_own_setting')
    expect(addressFieldError(pandaHost, 'http://PandaBreath.local/')).toBe('store.address_port_has_own_setting')
  })

  it('lets a bare host through whatever its case', () => {
    expect(addressFieldError(pandaHost, ' PandaBreath.local ')).toBeNull()
  })

  it('turns down a backslash or an escape, which the parser reads as something else', () => {
    expect(addressFieldError(pandaHost, '192.168.1.50\\8080')).toBe('store.address_port_has_own_setting')
    expect(addressFieldError(pandaHost, 'Panda%42reath.local')).toBe('store.address_port_has_own_setting')
  })

  it('lets through a host the parser rewrites, since no port was typed', () => {
    expect(addressFieldError(pandaHost, 'Küche-Panda.local')).toBeNull()
    expect(addressFieldError(pandaHost, '192.168.001.050')).toBeNull()
    expect(addressFieldError(pandaHost, '[fe80::1]')).toBeNull()
  })

  it('keeps a port in an address that has no port setting of its own', () => {
    expect(addressFieldError(spoolmanServer, '192.168.1.50:8000')).toBeNull()
  })

  it('blocks the form when a host carries a port its plugin would ignore', () => {
    expect(configAddressError(pandaBreathConfig, { PANDA_HOST: '192.168.1.50:8080', PANDA_PORT: '80' }))
      .toBe('store.address_port_has_own_setting')
  })
})

describe('addressFieldWebAddress', () => {
  it('asks the host at the port the plugin is set to use', () => {
    const pluginPort = pluginPortValue(pandaHost, { PANDA_PORT: '8080' })

    expect(addressFieldWebAddress(pandaHost, '192.168.1.50', pluginPort)).toBe('http://192.168.1.50:8080')
  })

  it('falls back to the port setting default when the form does not show it', () => {
    const pluginPort = pluginPortValue(pandaHost, {})

    expect(addressFieldWebAddress(pandaHost, 'PandaBreath.local', pluginPort)).toBe('http://pandabreath.local:80')
  })

  it('asks over plain http even on 443, the way the plugin connects', () => {
    expect(addressFieldWebAddress(pandaHost, '192.168.1.50', '443')).toBe('http://192.168.1.50:443')
  })

  it('reads a port default that arrives as a JSON number', () => {
    const [numberDefaultHost] = settingFields([
      { key: 'PANDA_HOST', label: 'Host', type: 'text' },
      { key: 'PANDA_PORT', label: 'Port', type: 'number', default: 8080 as unknown as string },
    ], undefined) ?? []

    expect(addressFieldWebAddress(numberDefaultHost, '192.168.1.50', pluginPortValue(numberDefaultHost, {})))
      .toBe('http://192.168.1.50:8080')
  })

  // A plugin's variable default for the port wins over its config entry's, as main sends it, so a check
  // of a form that does not show the port must use that port, not the config entry's.
  it('checks at the port the port field starts from when the variable default overrides the config one', () => {
    const [hostField, portField] = settingFields([
      { key: 'PANDA_HOST', label: 'Host', type: 'text' },
      { key: 'PANDA_PORT', label: 'Port', type: 'number', default: '80' },
    ], [{ name: 'PANDA_PORT', default: 8080 }]) ?? []

    expect(portField.default).toBe('8080')
    expect(addressFieldWebAddress(hostField, '192.168.1.50', pluginPortValue(hostField, {}))).toBe('http://192.168.1.50:8080')
  })

  it('asks nothing while the port setting is empty', () => {
    expect(addressFieldWebAddress(pandaHost, '192.168.1.50', '')).toBeNull()
  })

  it('asks nothing for a host that carries a port the plugin would ignore', () => {
    expect(addressFieldWebAddress(pandaHost, '192.168.1.50:8080', '80')).toBeNull()
  })

  it('asks an address with no port setting at the port typed', () => {
    expect(addressFieldWebAddress(spoolmanServer, '192.168.1.50:8000')).toBe('http://192.168.1.50:8000')
  })
})

describe('tidiedAddress', () => {
  const [pandaHostField] = settingFields([
    { key: 'PANDA_HOST', label: 'Host', type: 'text' },
    { key: 'PANDA_PORT', label: 'Port', type: 'number', default: '80' },
  ], undefined) ?? []

  it('cuts a pasted link with no port down to the host when the port has its own setting', () => {
    expect(tidiedAddress(pandaHostField, 'https://PandaBreath.local/')).toBe('pandabreath.local')
  })

  it('keeps a written port, so the message can say where it belongs', () => {
    expect(tidiedAddress(pandaHostField, 'http://192.168.1.50:8080/')).toBe('192.168.1.50:8080')
  })

  it('keeps the port of a link for a field without a port setting', () => {
    expect(tidiedAddress({ key: 'SPOOLMAN_SERVER', label: 'Server', type: 'address', scope: 'global' }, 'https://spoolman.local/'))
      .toBe('spoolman.local:443')
  })
})
