// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { openAdapterPackage } from './adapter-package'
import type { OpenedAdapter } from './adapter-package'
import { signedAdapterPackage, throwawayKey, type ThrowawayKey } from './adapter-package.test.helpers'
import { openKeptCopy, saveKeptCopy } from './kept-copy'

var orgKey: ThrowawayKey
var strangerKey: ThrowawayKey
var keptRoot: string

vi.mock('electron', () => ({ app: { getPath: () => tmpdir() } }))

const PRINTER = 'p-1733000000000'
const ADAPTER = 'acme-printer'

beforeAll(async () => {
  orgKey = await throwawayKey('Org')
  strangerKey = await throwawayKey('Stranger')
})

beforeEach(() => {
  keptRoot = mkdtempSync(join(tmpdir(), 'b3d-kept-'))
})

async function provedCopy(version: string): Promise<OpenedAdapter> {
  const archiveBytes = await signedAdapterPackage({ id: ADAPTER, version }, orgKey)

  return openAdapterPackage(archiveBytes, { id: ADAPTER, version }, orgKey.armoredPublicKey)
}

function keepBytes(content: Buffer): void {
  mkdirSync(join(keptRoot, PRINTER), { recursive: true })
  writeFileSync(join(keptRoot, PRINTER, `${ADAPTER}.b3`), content)
}

describe('the kept copy of a printer', () => {
  it('opens back as the same proved copy it was saved from', async () => {
    saveKeptCopy(keptRoot, PRINTER, await provedCopy('1.0.0'))
    const reopened = await openKeptCopy(keptRoot, PRINTER, ADAPTER, orgKey.armoredPublicKey)

    expect(reopened?.version).toBe('1.0.0')
    expect(reopened?.clientSource).toBe('// client of acme-printer 1.0.0\n')
  })

  it('is replaced by the copy the printer ran last', async () => {
    saveKeptCopy(keptRoot, PRINTER, await provedCopy('1.0.0'))
    saveKeptCopy(keptRoot, PRINTER, await provedCopy('1.1.0'))

    expect((await openKeptCopy(keptRoot, PRINTER, ADAPTER, orgKey.armoredPublicKey))?.version).toBe('1.1.0')
  })

  it('is one file, with no half-written one beside it', async () => {
    saveKeptCopy(keptRoot, PRINTER, await provedCopy('1.0.0'))

    expect(readdirSync(join(keptRoot, PRINTER))).toEqual([`${ADAPTER}.b3`])
  })

  it('is kept per printer', async () => {
    saveKeptCopy(keptRoot, PRINTER, await provedCopy('1.0.0'))

    expect(await openKeptCopy(keptRoot, 'p-other', ADAPTER, orgKey.armoredPublicKey)).toBeNull()
  })

  it('is kept per adapter', async () => {
    saveKeptCopy(keptRoot, PRINTER, await provedCopy('1.0.0'))

    expect(await openKeptCopy(keptRoot, PRINTER, 'other-adapter', orgKey.armoredPublicKey)).toBeNull()
  })
})

describe('a kept copy that cannot be used', () => {
  it('is null when the printer never ran a job from this computer', async () => {
    expect(await openKeptCopy(keptRoot, PRINTER, ADAPTER, orgKey.armoredPublicKey)).toBeNull()
  })

  it('throws when its manifest names no version', async () => {
    keepBytes(await signedAdapterPackage({ id: ADAPTER, version: '1.0.0', manifestOverrides: { version: undefined } }, orgKey))

    await expect(openKeptCopy(keptRoot, PRINTER, ADAPTER, orgKey.armoredPublicKey)).rejects.toThrow(/names no version/)
  })

  it('throws when the file on disk is not a package', async () => {
    keepBytes(Buffer.from('not a zip'))

    await expect(openKeptCopy(keptRoot, PRINTER, ADAPTER, orgKey.armoredPublicKey)).rejects.toThrow(/not a readable .b3 archive/)
  })

  it('throws when the bytes on disk are not signed by the org', async () => {
    keepBytes(await signedAdapterPackage({ id: ADAPTER, version: '1.0.0' }, strangerKey))

    await expect(openKeptCopy(keptRoot, PRINTER, ADAPTER, orgKey.armoredPublicKey)).rejects.toThrow('is not signed by the Bespok3d key')
  })

  it('refuses a printer id that would leave the kept folder', async () => {
    await expect(openKeptCopy(keptRoot, '../escape', ADAPTER, orgKey.armoredPublicKey)).rejects.toThrow(/not a usable/)
  })

  it('is never saved under a printer id that would leave the kept folder', async () => {
    const opened = await provedCopy('1.0.0')

    expect(() => saveKeptCopy(keptRoot, '../escape', opened)).toThrow(/not a usable/)
    expect(readdirSync(keptRoot)).toEqual([])
  })
})
