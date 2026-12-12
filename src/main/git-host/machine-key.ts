// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { createHash } from 'crypto'
import { execFileSync } from 'child_process'
import { existsSync, readFileSync } from 'fs'
import { userInfo } from 'os'
import { join } from 'path'

// The key of the file every Bespok3d version shares. safeStorage cannot be used for it: its key is
// tied to the app's name, so live and Staging would each hold a different one. Like OrcaSlicer's
// "encrypted file for token storage", the key comes from this computer's id and the user's name, so
// every Bespok3d version of this user on this computer derives the same key, and a copy of the file
// taken to another computer cannot be opened. Both parts can be learned by anyone on this computer, so
// against other users only the file's owner-only mode protects it, as with OrcaSlicer.
const IOREG_PLATFORM_UUID = /"IOPlatformUUID" = "([^"]+)"/
const REG_MACHINE_GUID = /MachineGuid\s+REG_SZ\s+(\S+)/
const LINUX_MACHINE_ID_FILES = ['/etc/machine-id', '/var/lib/dbus/machine-id']
// systemd leaves /etc/machine-id empty in containers, or "uninitialized" until the first boot ends.
const UNSET_LINUX_MACHINE_IDS = ['', 'uninitialized']

const derivedKeys = new Map<string, Buffer>()

export function platformUuidFromIoreg(ioregOutput: string): string | null {
  return IOREG_PLATFORM_UUID.exec(ioregOutput)?.[1] ?? null
}

export function machineGuidFromRegistry(registryOutput: string): string | null {
  return REG_MACHINE_GUID.exec(registryOutput)?.[1] ?? null
}

function macMachineId(): string | null {
  return platformUuidFromIoreg(execFileSync('/usr/sbin/ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice'], { encoding: 'utf8' }))
}

// /reg:64 reads the 64-bit registry view, where Windows keeps MachineGuid, whatever the app's own build.
function windowsMachineId(): string | null {
  const registryTool = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'reg.exe')
  const registryArguments = ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid', '/reg:64']

  return machineGuidFromRegistry(execFileSync(registryTool, registryArguments, { encoding: 'utf8', windowsHide: true }))
}

export function usableLinuxMachineId(idFileTexts: string[]): string | null {
  return idFileTexts.map((idFileText) => idFileText.trim()).find((machineId) => !UNSET_LINUX_MACHINE_IDS.includes(machineId)) ?? null
}

function linuxMachineId(): string | null {
  return usableLinuxMachineId(LINUX_MACHINE_ID_FILES.filter(existsSync).map((idFile) => readFileSync(idFile, 'utf8')))
}

const MACHINE_ID_READERS: Record<string, () => string | null> = { darwin: macMachineId, win32: windowsMachineId }

function machineId(): string {
  const readMachineId = MACHINE_ID_READERS[process.platform] ?? linuxMachineId
  const foundId = readMachineId()
  if (!foundId) throw new Error('This computer does not tell its id, so the shared sign-in file cannot be used')

  return foundId
}

export function sharedFileKey(): Buffer {
  const cached = derivedKeys.get('shared-file')
  if (cached) return cached
  const derived = createHash('sha256').update(`${machineId()}:${userInfo().username}`).digest()
  derivedKeys.set('shared-file', derived)

  return derived
}
