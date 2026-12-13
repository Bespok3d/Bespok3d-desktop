// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { chmodSync, mkdtempSync, mkdirSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import AdmZip from 'adm-zip'

const userDataDir = mkdtempSync(join(tmpdir(), 'b3-local-'))
vi.mock('electron', () => ({ app: { getPath: () => userDataDir } }))

import { addLocalPackages, removeLocalPackage, readLocalDoc, userLocalIndexExists, userLocalDir } from './index'
import { CPU_TEMP_MANIFEST as FULL } from './manifest-fixture'

function makeB3(manifest: Record<string, unknown>, withDoc: boolean): string {
  const zip = new AdmZip()
  zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest)))
  zip.addFile('files/cfg/klipper/cpu-temp.cfg', Buffer.from('[temperature_sensor Rockchip]\n'))
  if (withDoc) zip.addFile('doc/README.md', Buffer.from(`# ${manifest.name as string}\n`))
  const out = join(userDataDir, `drop-${manifest.name}-${manifest.version}.b3`)
  zip.writeZip(out)

  return out
}

function listedPluginNames(): string[] {
  const index = JSON.parse(readFileSync(join(userLocalDir(), 'index.json'), 'utf8')) as { plugins: { name: string }[] }

  return index.plugins.map((entry) => entry.name)
}

beforeEach(() => {
  if (existsSync(userLocalDir())) rmSync(userLocalDir(), { recursive: true, force: true })
})

describe('addLocalPackages / removeLocalPackage (filesystem)', () => {
  it('ingests a dropped .b3, indexes it, and stages its doc', () => {
    const result = addLocalPackages([makeB3(FULL, true)])
    expect(result.errors).toEqual([])
    expect(result.added[0]).toMatchObject({ id: 'cpu-temp', version: '0.1.2', metadataComplete: true })
    expect(userLocalIndexExists()).toBe(true)
    expect(existsSync(join(userLocalDir(), 'cpu-temp-0.1.2.b3'))).toBe(true)
    expect(readLocalDoc('cpu-temp', 'README.md')).toContain('# cpu-temp')
  })

  it('replaces the prior local copy when a new version of the same id is dropped', () => {
    addLocalPackages([makeB3(FULL, false)])
    addLocalPackages([makeB3({ ...FULL, version: '0.2.0' }, false)])
    const b3s = readdirSync(userLocalDir()).filter((name) => name.startsWith('cpu-temp-') && name.endsWith('.b3'))
    expect(b3s).toEqual(['cpu-temp-0.2.0.b3'])
  })

  it('reports a clear error for a corrupt file without aborting the batch', () => {
    const ok = makeB3(FULL, false)
    const bad = join(userDataDir, 'broken.b3')
    writeFileSync(bad, Buffer.from('not a zip'))
    const result = addLocalPackages([bad, ok])
    expect(result.added).toHaveLength(1)
    expect(result.errors[0].message).toContain("isn't a valid .b3")
  })

  it('removes a local package and drops the store when it was the last one', () => {
    addLocalPackages([makeB3(FULL, false)])
    removeLocalPackage('cpu-temp')
    expect(userLocalIndexExists()).toBe(false)
  })
})

// Root and Windows ignore a folder's or file's write permission, so a blocked delete cannot be staged.
const CANNOT_BLOCK_WRITES = process.getuid?.() === 0 || process.platform === 'win32'

describe('removeLocalPackage when the files are gone or stuck', () => {
  it('removes nothing and reports no error when the store folder is already gone', () => {
    addLocalPackages([makeB3(FULL, false)])
    rmSync(userLocalDir(), { recursive: true, force: true })

    expect(() => removeLocalPackage('cpu-temp')).not.toThrow()
    expect(existsSync(userLocalDir())).toBe(false)
  })

  it.skipIf(CANNOT_BLOCK_WRITES)('keeps where a package came from when its files could not be deleted', () => {
    addLocalPackages([makeB3(FULL, false), makeB3({ ...FULL, name: 'gpu-temp' }, false)])
    chmodSync(userLocalDir(), 0o500)
    try {
      expect(() => removeLocalPackage('cpu-temp')).toThrow()
    } finally {
      chmodSync(userLocalDir(), 0o700)
    }

    expect(JSON.parse(readFileSync(join(userLocalDir(), 'origins.json'), 'utf8'))).toHaveProperty('cpu-temp', 'sideloaded')
  })

  it.skipIf(CANNOT_BLOCK_WRITES)('stops listing a deleted package even when its origin could not be forgotten', () => {
    addLocalPackages([makeB3(FULL, false), makeB3({ ...FULL, name: 'gpu-temp' }, false)])
    chmodSync(join(userLocalDir(), 'origins.json'), 0o400)

    expect(() => removeLocalPackage('cpu-temp')).toThrow()
    expect(listedPluginNames()).toEqual(['gpu-temp'])
  })

  it('removes a package even when the list file is broken, and rebuilds the list', () => {
    addLocalPackages([makeB3(FULL, false), makeB3({ ...FULL, name: 'gpu-temp' }, false)])
    writeFileSync(join(userLocalDir(), 'index.json'), '{ broken')

    removeLocalPackage('cpu-temp')
    expect(existsSync(join(userLocalDir(), 'cpu-temp-0.1.2.b3'))).toBe(false)
    expect(listedPluginNames()).toEqual(['gpu-temp'])
  })
})

describe('addLocalPackages refuses what only the Bespok3d list may supply', () => {
  it('refuses a sideloaded adapter .b3 and keeps nothing of it', () => {
    const result = addLocalPackages([makeB3({ ...FULL, name: 'acme-printer', kind: 'adapter' }, false)])
    expect(result.added).toEqual([])
    expect(result.errors[0].message).toContain('adapters only come from the Bespok3d list')
    expect(userLocalIndexExists()).toBe(false)
  })

  it('refuses a .b3p airgap bundle, so a bundle can never bring an adapter into the app', () => {
    const bundle = new AdmZip()
    bundle.addFile('bundle.json', Buffer.from(JSON.stringify({ packages: [{ name: 'acme-printer', file: 'packages/acme-printer-1.0.0.b3' }] })))
    bundle.addFile('packages/acme-printer-1.0.0.b3', Buffer.from('adapter bytes'))
    const bundlePath = join(userDataDir, 'fleet.b3p')
    bundle.writeZip(bundlePath)

    const result = addLocalPackages([bundlePath])
    expect(result.added).toEqual([])
    expect(result.errors[0].message).toContain("isn't a valid .b3")
  })
})

// The id comes from the window; a path in it must not reach outside the local store.
describe('a plugin id that is not a plugin name', () => {
  const outsideDir = join(userDataDir, 'outside')

  beforeEach(() => {
    mkdirSync(join(outsideDir, 'doc'), { recursive: true })
    writeFileSync(join(outsideDir, 'doc', 'README.md'), 'not a plugin doc\n')
  })

  it('refuses to remove it and leaves the folder outside the store alone', () => {
    addLocalPackages([makeB3(FULL, false)])

    expect(() => removeLocalPackage('../outside')).toThrow('Invalid plugin id')
    expect(existsSync(join(outsideDir, 'doc', 'README.md'))).toBe(true)
    expect(userLocalIndexExists()).toBe(true)
  })

  it('reads no doc for it', () => {
    expect(readLocalDoc('../outside', 'README.md')).toBeNull()
  })

  it('reads no doc for an id that is not text', () => {
    expect(readLocalDoc(5 as unknown as string, 'README.md')).toBeNull()
  })

  it('reads no doc for a doc path that is not text', () => {
    addLocalPackages([makeB3(FULL, true)])

    expect(readLocalDoc('cpu-temp', 5 as unknown as string)).toBeNull()
  })

  it('reads no doc for a doc path that is a folder', () => {
    addLocalPackages([makeB3(FULL, true)])
    mkdirSync(join(userLocalDir(), 'cpu-temp', 'doc', 'images'))

    expect(readLocalDoc('cpu-temp', 'images')).toBeNull()
  })
})
