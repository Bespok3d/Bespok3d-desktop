// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { useState } from 'react'
import { screen } from '@testing-library/react'
import { setup } from '../../../test/harness'
import type { PluginConfigField } from '../../../data/types'
import { FieldInput } from './field-input'

const hostnameField: PluginConfigField = { key: 'TS_HOSTNAME', label: 'Hostname', type: 'hostname', scope: 'printer' }

// The field as the config form drives it: what is typed comes back into it.
function FieldUnderTest() {
  const [hostname, setHostname] = useState('')

  return <FieldInput field={hostnameField} value={hostname} formValues={{}} onChange={setHostname} />
}

describe('HostnameField', () => {
  it('keeps what is typed while the user is still typing', async () => {
    var { user } = setup(<FieldUnderTest />)

    await user.type(screen.getByRole('textbox'), 'Workshop U1')

    expect(screen.getByRole('textbox')).toHaveValue('Workshop U1')
  })

  it('shows the final hostname once the user leaves the field', async () => {
    var { user } = setup(<FieldUnderTest />)

    await user.type(screen.getByRole('textbox'), 'My.Workshop U1!')
    await user.tab()

    expect(screen.getByRole('textbox')).toHaveValue('my-workshop-u1')
  })

  it('empties the field when nothing typed can be a hostname', async () => {
    var { user } = setup(<FieldUnderTest />)

    await user.type(screen.getByRole('textbox'), '!!!')
    await user.tab()

    expect(screen.getByRole('textbox')).toHaveValue('')
  })
})
