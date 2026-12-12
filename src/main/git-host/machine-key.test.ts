// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { machineGuidFromRegistry, platformUuidFromIoreg, usableLinuxMachineId } from './machine-key'

const IOREG_OUTPUT = `+-o J316sAP  <class IOPlatformExpertDevice, id 0x100000254, registered, matched, active, busy 0 (2 ms), retain 39>
    {
      "IOPlatformSerialNumber" = "C02XXXXXXXXX"
      "IOPlatformUUID" = "4C4C4544-0042-3010-8052-B4C04F4E3732"
      "model" = <"MacBookPro18,3">
    }`

const REG_OUTPUT = `
HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Cryptography
    MachineGuid    REG_SZ    6f1d2e8a-3b4c-4d5e-8f90-a1b2c3d4e5f6

`

describe('reading this computer id', () => {
  it('finds the platform UUID in the macOS ioreg answer', () => {
    expect(platformUuidFromIoreg(IOREG_OUTPUT)).toBe('4C4C4544-0042-3010-8052-B4C04F4E3732')
  })

  it('finds the MachineGuid in the Windows registry answer', () => {
    expect(machineGuidFromRegistry(REG_OUTPUT)).toBe('6f1d2e8a-3b4c-4d5e-8f90-a1b2c3d4e5f6')
  })

  it('skips a Linux id file that is empty or not set up yet', () => {
    expect(usableLinuxMachineId(['\n', 'uninitialized\n', 'b08dfa6083e7567a1921a715000001fb\n'])).toBe('b08dfa6083e7567a1921a715000001fb')
    expect(usableLinuxMachineId(['uninitialized\n'])).toBe(null)
  })

  it('answers null when the id is missing', () => {
    expect(platformUuidFromIoreg('"model" = <"MacBookPro18,3">')).toBe(null)
    expect(machineGuidFromRegistry('ERROR: The system was unable to find the specified registry key or value.')).toBe(null)
  })
})
