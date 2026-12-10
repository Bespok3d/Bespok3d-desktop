// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { provedPackageFiles } from './package-files'

const MANIFEST = Buffer.from('{"name":"acme-printer"}')

const LISTED_MEMBERS: Array<[string, string]> = [
  ['files/client.js', 'client'],
  ['files/assets/b.cfg', 'b'],
  ['files/assets/a.cfg', 'a'],
  ['files/assetsextra.cfg', 'extra'],
]

function packageFiles(): ReturnType<typeof provedPackageFiles> {
  return provedPackageFiles(MANIFEST, new Map(LISTED_MEMBERS.map(([memberPath, memberText]) => [memberPath, Buffer.from(memberText)])))
}

describe('provedPackageFiles', () => {
  it('reads the signed manifest', async () => {
    expect(Buffer.from(await packageFiles().read('manifest.json')).toString()).toBe('{"name":"acme-printer"}')
  })

  it.each(LISTED_MEMBERS)('reads the listed member %s', async (memberPath, memberText) => {
    expect(Buffer.from(await packageFiles().read(memberPath)).toString()).toBe(memberText)
  })

  it('refuses a file the proof did not cover', async () => {
    await expect(packageFiles().read('manifest.json.sig')).rejects.toThrow('The adapter package has no file manifest.json.sig')
  })

  it('lists the files under a directory, sorted, without a sibling sharing its prefix', async () => {
    expect(await packageFiles().list('files/assets')).toEqual(['files/assets/a.cfg', 'files/assets/b.cfg'])
    expect(await packageFiles().list('files/assets/')).toEqual(['files/assets/a.cfg', 'files/assets/b.cfg'])
  })

  it('lists every file from the package root', async () => {
    expect(await packageFiles().list('')).toEqual(['files/assets/a.cfg', 'files/assets/b.cfg', 'files/assetsextra.cfg', 'files/client.js', 'manifest.json'])
  })
})
