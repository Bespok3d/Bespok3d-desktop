// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { existsSync, readFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { describe, it, expect } from 'vitest'
import { DEVICE_RUNTIME_USER, DEVICE_WORKSPACE, WORKSPACE_SYSTEM_VERSION, WORKSPACE_TREE_DIRS } from './device-target'

// The device harness lays the U1 adapter's workspace tree itself, because the adapter's step runs only
// in the app's sandbox. These read the adapter's own source so the two copies cannot drift apart.
const U1_ADAPTER_DIR = fileURLToPath(new URL('../../../adapters/snapmaker-u1/', import.meta.url))
const WORKSPACE_STEP_SOURCE = `${U1_ADAPTER_DIR}client/enroll-steps/workspace.ts`
const ADAPTER_PATHS_SOURCE = `${U1_ADAPTER_DIR}client/paths.ts`
const ADAPTER_PATHS_JSON = `${U1_ADAPTER_DIR}jinni/paths.json`
const ADAPTER_METADATA_SOURCE = `${U1_ADAPTER_DIR}client/metadata.ts`
const WORKSPACE_DIR_IN_STEP = /\$\{BESPOK3D\}\/([\w/.-]+)/g
const SYSTEM_VERSION_IN_PATHS = /BESPOK3D_SYSTEM_VERSION = '([^']+)'/
const RUNTIME_USER_IN_METADATA = /runtime_user: '([^']+)'/

function adapterWorkspaceDirs(): string[] {
  const stepSource = readFileSync(WORKSPACE_STEP_SOURCE, 'utf-8')
  const mkdirCommand = stepSource.slice(stepSource.indexOf('mkdir -p'), stepSource.indexOf('&&'))

  return [...mkdirCommand.matchAll(WORKSPACE_DIR_IN_STEP)].map((dirMatch) => dirMatch[1])
}

function adapterPaths(): Record<string, string> {
  return JSON.parse(readFileSync(ADAPTER_PATHS_JSON, 'utf-8'))
}

// The step chowns the tree to the runtime user the adapter declares, handed to it as ctx.runtimeUser.
function adapterRuntimeUser(): string | undefined {
  return readFileSync(ADAPTER_METADATA_SOURCE, 'utf-8').match(RUNTIME_USER_IN_METADATA)?.[1]
}

describe.skipIf(!existsSync(U1_ADAPTER_DIR))('the workspace tree the device harness lays', () => {
  it('makes the same directories as the U1 adapter create-workspace step', () => {
    expect(WORKSPACE_TREE_DIRS).toEqual(adapterWorkspaceDirs())
  })

  it('writes the same system version as the U1 adapter', () => {
    expect(readFileSync(ADAPTER_PATHS_SOURCE, 'utf-8').match(SYSTEM_VERSION_IN_PATHS)?.[1]).toBe(WORKSPACE_SYSTEM_VERSION)
  })

  it('roots the tree and owns it the way the U1 adapter does', () => {
    expect({ root: DEVICE_WORKSPACE, owner: DEVICE_RUNTIME_USER })
      .toEqual({ root: adapterPaths().BESPOK3D, owner: adapterRuntimeUser() })
  })
})
