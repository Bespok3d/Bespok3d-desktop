// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { codedRefusal } from '@bespok3d/contract'
import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { setup } from '../../../test/harness'
import type { PluginConfigField } from '../../../data/types'
import { PluginConfigSection } from './config-section'
import { makeT } from '../../../i18n'
import { missingSettingMessage } from '../../../../../main/store/missing-setting'
import { displacedRefusal, displacedMovesFailure } from '../../../data/ports/displaced-refusal'
import { makePlugin } from '../../../test/fixtures'
import { settingFields } from '../../../data/setting-fields'
import type { ConfigTruthTier } from './config-truth'

const en = makeT('en')

const serverField: PluginConfigField = { key: 'SPOOLMAN_SERVER', label: 'Server', type: 'url', scope: 'global' }

const SAVED_WITHOUT_PROTOCOL = { SPOOLMAN_SERVER: '192.0.2.50:8000' }

// An address saved before protocols were asked for: the panel footer judges it, so what the section
// shows must reach the panel or the footer keeps asking for something the user already picked.
function installedSection(onValuesChange: (values: Record<string, string>) => void, reconfigure = vi.fn()) {
  return setup(
    <PluginConfigSection
      fields={[serverField]}
      current={SAVED_WITHOUT_PROTOCOL}
      installed
      printerId="printer-1"
      pluginId="spoolman"
      onValuesChange={onValuesChange}
    />,
    { b3d: { store: { reconfigure } } },
  )
}

async function pickHttps(user: ReturnType<typeof setup>['user'], container: HTMLElement): Promise<void> {
  await user.click(container.querySelector('.cfg-field button.input') as HTMLButtonElement)
  await user.selectOptions(screen.getByRole('combobox'), 'https')
}

describe('PluginConfigSection', () => {
  it('reports the address on screen even when the plugin is already installed', async () => {
    var onValuesChange = vi.fn()
    var { user, container } = installedSection(onValuesChange)

    await pickHttps(user, container)

    expect(onValuesChange).toHaveBeenLastCalledWith({ SPOOLMAN_SERVER: 'https://192.0.2.50:8000' })
  })

  it('puts the saved address back in front of the panel when the edit is cancelled', async () => {
    var onValuesChange = vi.fn()
    var { user, container } = installedSection(onValuesChange)

    await pickHttps(user, container)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onValuesChange).toHaveBeenLastCalledWith(SAVED_WITHOUT_PROTOCOL)
  })

  // main-index issue 13: a reconfigure whose call to the printer's daemon got no answer.
  it('says the printer did not answer when applying timed out, with the raw words one click away', async () => {
    var unansweredCall = "Error invoking remote method 'store:reconfigure': Error: connect ETIMEDOUT 192.0.2.50:4269"
    var { user, container } = installedSection(vi.fn(), vi.fn().mockRejectedValue(new Error(unansweredCall)))

    await pickHttps(user, container)
    await user.click(screen.getByRole('button', { name: en('store.update_config') }))

    expect(await screen.findByText(en('failure.printer_no_answer'))).toBeInTheDocument()
    expect(screen.queryByText(unansweredCall)).toBeNull()
    await user.click(screen.getByTitle(en('explainer.show')))
    expect(screen.getByText(unansweredCall)).toBeInTheDocument()
  })

  // A config save the printer refused for a setting with no value showed the raw "daemon 409: {json}".
  it('names the setting the printer needs a value for by the label its form shows', async () => {
    var refused = `Error invoking remote method 'store:reconfigure': Error: ${missingSettingMessage(['SPOOLMAN_SERVER'])}`
    var { user, container } = installedSection(vi.fn(), vi.fn().mockRejectedValue(new Error(refused)))

    await pickHttps(user, container)
    await user.click(screen.getByRole('button', { name: en('store.update_config') }))

    expect(await screen.findByText(en('store.config_missing_setting', { settings: 'Server' }))).toBeInTheDocument()
  })

  it('writes a printer refusal of the save in the user language', async () => {
    var refusal = codedRefusal('blocked', { actions: ['restart-klipper'] }, 'The printer is busy.')
    var refused = `Error invoking remote method 'store:reconfigure': Error: ${refusal}`
    var { user, container } = installedSection(vi.fn(), vi.fn().mockRejectedValue(new Error(refused)))

    await pickHttps(user, container)
    await user.click(screen.getByRole('button', { name: en('store.update_config') }))

    expect(await screen.findByText(en('refusal.blocked', { actions: 'Klipper' }))).toBeInTheDocument()
  })
})

// Claiming the port moved another web UI, and the printer refused THAT plugin for a setting with no
// value: the message named the setting by this plugin's labels, as if this plugin lacked it.
describe('PluginConfigSection when the web UI its port moves is refused', () => {
  const portField: PluginConfigField = { key: 'FLUIDD_PORT', label: 'Port', type: 'http-port', scope: 'global' }
  const movedPlugin = makePlugin({ id: 'mainsail', title: 'Mainsail', config: [{ key: 'MOONRAKER_HOST', label: 'Moonraker address', type: 'text', scope: 'global' }] })

  function refusedMoves(plugins: typeof movedPlugin[]) {
    var printerRefusal = new Error(missingSettingMessage(['MOONRAKER_HOST']))

    return displacedMovesFailure(plugins.map((plugin) => ({ status: 'fulfilled' as const, value: displacedRefusal(plugin, printerRefusal) })))
  }

  it('names the moved plugin and the setting it needs', async () => {
    var refusal = refusedMoves([movedPlugin])
    var portClaim = { swapNote: () => null, steppedDownPort: () => null, claim: vi.fn().mockRejectedValue(refusal) }
    var { user, container } = setup(
      <PluginConfigSection fields={[serverField, portField]} current={{ ...SAVED_WITHOUT_PROTOCOL, FLUIDD_PORT: '80' }} installed printerId="printer-1" pluginId="fluidd" portClaim={portClaim} />,
    )

    await pickHttps(user, container)
    await user.click(screen.getByRole('button', { name: en('store.update_config') }))

    expect(await screen.findByText(en('store.config_missing_setting_other', { plugin: 'Mainsail', settings: 'Moonraker address' }))).toBeInTheDocument()
  })

  it('names every refused moved plugin, not just the first', async () => {
    var secondMoved = makePlugin({ id: 'klipperscreen-web', title: 'KlipperScreen Web', config: movedPlugin.config })
    var portClaim = { swapNote: () => null, steppedDownPort: () => null, claim: vi.fn().mockRejectedValue(refusedMoves([movedPlugin, secondMoved])) }
    var { user, container } = setup(
      <PluginConfigSection fields={[serverField, portField]} current={{ ...SAVED_WITHOUT_PROTOCOL, FLUIDD_PORT: '80' }} installed printerId="printer-1" pluginId="fluidd" portClaim={portClaim} />,
    )

    var shown: HTMLElement
    await pickHttps(user, container)
    await user.click(screen.getByRole('button', { name: en('store.update_config') }))

    shown = await screen.findByText(new RegExp('^Mainsail needs'))
    expect(shown).toHaveTextContent(en('store.config_missing_setting_other', { plugin: 'KlipperScreen Web', settings: 'Moonraker address' }))
  })
})

// The camera plugin saves its freeze-recovery toggle as "1", and the installed view showed that "1"
// where the user expects to read whether the setting is on.
describe('an installed toggle setting', () => {
  const freezeRecovery: PluginConfigField = { key: 'CAMERA_FREEZE_RECOVERY', label: 'Wake a frozen built-in camera', type: 'toggle', scope: 'global', onValue: '1', offValue: '0' }

  function shownFor(saved: string): string {
    var { container } = setup(<PluginConfigSection fields={[freezeRecovery]} current={{ CAMERA_FREEZE_RECOVERY: saved }} installed printerId="printer-1" pluginId="u1-hw-camera" />)

    return container.querySelector('.cfg-field button.input')?.textContent ?? ''
  }

  it('reads On for the plugin word for on', () => {
    expect(shownFor('1')).toBe(en('store.config_on'))
  })

  it('reads Off for the plugin word for off', () => {
    expect(shownFor('0')).toBe(en('store.config_off'))
  })
})

// A manifest that writes its switch's off value as the number 0 showed "0" and saved the number.
describe('a toggle whose manifest writes its values as numbers', () => {
  const [numberToggle] = settingFields([{ key: 'FREEZE_RECOVERY', label: 'Wake a frozen camera', type: 'toggle', onValue: 1, offValue: 0 }], undefined) ?? []

  it('reads Off for the off value', () => {
    var { container } = setup(<PluginConfigSection fields={[numberToggle]} current={{ FREEZE_RECOVERY: '0' }} installed printerId="printer-1" pluginId="u1-hw-camera" />)

    expect(container.querySelector('.cfg-field button.input')).toHaveTextContent(en('store.config_off'))
  })

  it('saves the off value as text', async () => {
    var onValuesChange = vi.fn()
    var { user } = setup(<PluginConfigSection fields={[numberToggle]} current={{ FREEZE_RECOVERY: '1' }} installed={false} pluginId="u1-hw-camera" onValuesChange={onValuesChange} />)

    await user.click(screen.getByRole('switch'))

    expect(onValuesChange).toHaveBeenLastCalledWith({ FREEZE_RECOVERY: '0' })
  })
})

// Bespok3d-desktop#77: a secret setting (a password, an API key) is never shown back on screen.
describe('PluginConfigSection secret settings', () => {
  const tokenField: PluginConfigField = { key: 'API_TOKEN', label: 'API token', type: 'text', scope: 'global', secret: true }

  it('masks a saved secret in the row and types it into a password field', async () => {
    var { user, container } = setup(
      <PluginConfigSection fields={[tokenField]} current={{ API_TOKEN: 'hunter2' }} installed printerId="printer-1" pluginId="notify" />,
    )

    expect(screen.queryByText('hunter2')).toBeNull()
    await user.click(container.querySelector('.cfg-field button.input') as HTMLButtonElement)

    expect(container.querySelector('input[type="password"]')).toHaveValue('hunter2')
  })

  it('shows a secret toggle as on or off, as its switch does, since a switch hides nothing', () => {
    const secretToggle: PluginConfigField = { key: 'USE_TLS', label: 'Use TLS', type: 'toggle', scope: 'global', secret: true }
    setup(<PluginConfigSection fields={[secretToggle]} current={{ USE_TLS: 'true' }} installed printerId="printer-1" pluginId="notify" />)

    expect(screen.queryByText('\u2022'.repeat(8))).toBeNull()
  })
})

// A setting its plugin locks was never asked for, so the printer refused the install for a required
// one. The lock now holds only once the printer has a value for it.
describe('a locked setting', () => {
  const lockedField: PluginConfigField = { key: 'MODE', label: 'Mode', type: 'text', scope: 'global', required: true, userEditable: false }

  function rowFor(current: Record<string, string>, tier: ConfigTruthTier): HTMLButtonElement {
    var { container } = setup(<PluginConfigSection fields={[lockedField]} current={current} tier={tier} installed printerId="printer-1" pluginId="locked-plugin" />)

    return container.querySelector('.cfg-field button.input') as HTMLButtonElement
  }

  it('cannot be changed once the printer holds a value for it', () => {
    expect(rowFor({ MODE: 'fast' }, 'live')).toBeDisabled()
  })

  it('can be set while the printer says it holds no value for it', () => {
    expect(rowFor({}, 'live')).toBeEnabled()
  })

  it('stays locked when only this computer can say what was sent', () => {
    expect(rowFor({}, 'applied')).toBeDisabled()
    expect(rowFor({}, 'unknown')).toBeDisabled()
  })
})

describe('a field row', () => {
  const documentedField: PluginConfigField = { key: 'TOKEN', label: 'Token', type: 'text', scope: 'global', required: true, hint: 'Found in the service settings.' }

  it('marks a required field, shows its hint and no new tag', () => {
    const { container } = setup(<PluginConfigSection fields={[documentedField]} current={{ TOKEN: 'abc' }} installed={false} pluginId="notify" />)

    expect(container.querySelector('.cfg-label .req')).toHaveTextContent('*')
    expect(container.querySelector('.cfg-field .ink-3')).toHaveTextContent('Found in the service settings.')
    expect(container.querySelector('.pick-tag')).toBeNull()
  })

  it('tags a setting the new version added', () => {
    const { container } = setup(<PluginConfigSection fields={[{ ...documentedField, isNew: true }]} current={{ TOKEN: 'abc' }} installed={false} pluginId="notify" />)

    expect(container.querySelector('.cfg-label-row .pick-tag')).toHaveTextContent('New')
  })

  it('puts the scope switch in the label row and reports a flip with the shown value', async () => {
    var onScopeChange = vi.fn()
    var { user, container } = setup(
      <PluginConfigSection
        fields={[documentedField]} current={{ TOKEN: 'abc' }} installed={false} printerId="printer-1" pluginId="notify"
        scopes={{ TOKEN: 'global' }} onScopeChange={onScopeChange}
      />,
    )

    expect(container.querySelector('.cfg-label-row .seg-sm')).not.toBeNull()
    await user.click(screen.getByRole('button', { name: 'This printer' }))

    expect(onScopeChange).toHaveBeenCalledWith('TOKEN', 'printer', 'abc')
  })
})
