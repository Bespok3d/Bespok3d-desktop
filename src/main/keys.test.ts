// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, chmodSync, statSync, existsSync, readFileSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'

vi.mock('electron', () => ({ app: { getPath: vi.fn() } }))

import { generateKey, listKeys, removeKey, setDefault, setAssignments, setPublishedAt, setKeyIcon, localProfilesWithKey, importKeyFromProfile, exportPrivateKey, exportPublicKey, hasPrivateKey, hasMatchingPrivateKey, makeKeyFilesOwnerOnly } from './keys'
import { app } from 'electron'

const mockGetPath = vi.mocked(app.getPath)
const GOOD_KEY_ID = '0123456789ABCDEF0123456789ABCDEF01234567'

describe('key store: corrupt file resilience', () => {
  var testDir: string
  beforeEach(() => { testDir = mkdtempSync(join(tmpdir(), 'b3-keys-')); mockGetPath.mockReturnValue(testDir) })
  afterEach(() => { rmSync(testDir, { recursive: true, force: true }) })

  it('skips a corrupt key meta file and still lists the valid keys', () => {
    mkdirSync(join(testDir, 'keys'), { recursive: true })
    writeFileSync(join(testDir, 'keys', `${GOOD_KEY_ID}.meta.json`), JSON.stringify({ id: GOOD_KEY_ID, label: 'Good' }))
    writeFileSync(join(testDir, 'keys', 'broken.meta.json'), '{ not valid json')

    expect(listKeys().map((key) => key.id)).toEqual([GOOD_KEY_ID])
  })
})

describe('generateKey', () => {
  var testDir: string
  beforeEach(() => { testDir = mkdtempSync(join(tmpdir(), 'b3-keys-')); mockGetPath.mockReturnValue(testDir) })
  afterEach(() => { rmSync(testDir, { recursive: true, force: true }) })

  it('produces a key record with all required fields', async () => {
    const record = await generateKey({ label: 'Test Key' })
    expect(record.label).toBe('Test Key')
    expect(record.fingerprint).toBeTruthy()
    expect(record.publicKey).toContain('BEGIN PGP PUBLIC KEY BLOCK')
    expect(record.addedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('sets the first key as the default', async () => {
    const record = await generateKey({ label: 'First' })
    expect(record.isDefault).toBe(true)
  })

  it('does not set subsequent keys as the default', async () => {
    await generateKey({ label: 'First' })
    const second = await generateKey({ label: 'Second' })
    expect(second.isDefault).toBe(false)
  })

  it('persists the key so listKeys finds it after generation', async () => {
    const record = await generateKey({ label: 'Persisted' })
    expect(listKeys().some((key) => key.id === record.id)).toBe(true)
  })
})

describe('listKeys', () => {
  var testDir: string
  beforeEach(() => { testDir = mkdtempSync(join(tmpdir(), 'b3-keys-')); mockGetPath.mockReturnValue(testDir) })
  afterEach(() => { rmSync(testDir, { recursive: true, force: true }) })

  it('returns an empty array when no keys exist', () => {
    expect(listKeys()).toEqual([])
  })

  it('promotes the first key to default when none is marked default', async () => {
    const record = await generateKey({ label: 'Only Key' })
    expect(listKeys().find((key) => key.id === record.id)?.isDefault).toBe(true)
  })
})

describe('removeKey', () => {
  var testDir: string
  beforeEach(() => { testDir = mkdtempSync(join(tmpdir(), 'b3-keys-')); mockGetPath.mockReturnValue(testDir) })
  afterEach(() => { rmSync(testDir, { recursive: true, force: true }) })

  it('removes the key so it no longer appears in listKeys', async () => {
    const record = await generateKey({ label: 'To Remove' })
    removeKey(record.id)
    expect(listKeys().some((key) => key.id === record.id)).toBe(false)
  })

  it('promotes the next key to default when the default key is deleted', async () => {
    const firstKey = await generateKey({ label: 'First' })
    const secondKey = await generateKey({ label: 'Second' })
    removeKey(firstKey.id)
    expect(listKeys().find((key) => key.id === secondKey.id)?.isDefault).toBe(true)
  })
})

describe('setDefault', () => {
  var testDir: string
  beforeEach(() => { testDir = mkdtempSync(join(tmpdir(), 'b3-keys-')); mockGetPath.mockReturnValue(testDir) })
  afterEach(() => { rmSync(testDir, { recursive: true, force: true }) })

  it('marks the specified key as default and clears the others', async () => {
    const firstKey = await generateKey({ label: 'First' })
    const secondKey = await generateKey({ label: 'Second' })
    setDefault(secondKey.id)
    const updated = listKeys()
    expect(updated.find((key) => key.id === secondKey.id)?.isDefault).toBe(true)
    expect(updated.find((key) => key.id === firstKey.id)?.isDefault).toBe(false)
  })
})

describe('setAssignments: exclusive per {purpose, entityId}', () => {
  var testDir: string
  beforeEach(() => { testDir = mkdtempSync(join(tmpdir(), 'b3-keys-')); mockGetPath.mockReturnValue(testDir) })
  afterEach(() => { rmSync(testDir, { recursive: true, force: true }) })

  it('removes a conflicting assignment from another key when reassigned', async () => {
    const keyA = await generateKey({ label: 'A' })
    const keyB = await generateKey({ label: 'B' })
    setAssignments(keyA.id, [{ purpose: 'packages', entityId: 'my-repo' }])
    setAssignments(keyB.id, [{ purpose: 'packages', entityId: 'my-repo' }])
    const updated = listKeys()
    expect(updated.find((key) => key.id === keyA.id)?.assignments).toHaveLength(0)
    expect(updated.find((key) => key.id === keyB.id)?.assignments).toEqual([{ purpose: 'packages', entityId: 'my-repo' }])
  })
})

describe('local Bespok3d key import', () => {
  var testDir: string
  var activeProfile: string
  beforeEach(() => {
    testDir = mkdtempSync(join(tmpdir(), 'b3-key-profiles-'))
    activeProfile = 'Bespok3d'
    mockGetPath.mockImplementation((name) => name === 'appData' ? testDir : join(testDir, activeProfile))
  })
  afterEach(() => rmSync(testDir, { recursive: true, force: true }))

  it('finds and copies the same private key into Staging without copying settings or assignments', async () => {
    const original = await generateKey({ label: 'Publisher' })
    setAssignments(original.id, [{ purpose: 'packages', entityId: 'sample-repo' }])
    const privateKey = exportPrivateKey(original.id)
    activeProfile = 'Bespok3d Staging'

    expect(await localProfilesWithKey(original.fingerprint)).toEqual(['Bespok3d'])
    const imported = await importKeyFromProfile(original.fingerprint, 'Bespok3d', original.publicKey)

    expect(imported.fingerprint).toBe(original.fingerprint)
    expect(imported.assignments).toEqual([])
    expect(exportPrivateKey(original.id)).toBe(privateKey)
    expect(listKeys()).toHaveLength(1)
    await expect(importKeyFromProfile(original.fingerprint, 'Bespok3d', original.publicKey)).rejects.toThrow('already has')
  })

  it('refuses a private key that differs from the published public key', async () => {
    const source = await generateKey({ label: 'Source' })
    const other = await generateKey({ label: 'Other' })
    activeProfile = 'Bespok3d Staging'

    await expect(importKeyFromProfile(source.fingerprint, 'Bespok3d', other.publicKey)).rejects.toThrow('does not match')
    expect(listKeys()).toEqual([])
  })

  it('does not call a mismatched private file a usable match', async () => {
    const source = await generateKey({ label: 'Source' })
    const other = await generateKey({ label: 'Other' })
    writeFileSync(join(testDir, 'Bespok3d', 'keys', `${source.id}.priv.asc`), exportPrivateKey(other.id))

    expect(await hasMatchingPrivateKey(source.id)).toBe(false)
    activeProfile = 'Bespok3d Staging'
    expect(await localProfilesWithKey(source.id)).toEqual([])
  })
})

// A private signing key lets anyone who reads it sign packages and lists as this user.
describe('the keys folder an older app left open', () => {
  var testDir: string
  beforeEach(() => { testDir = mkdtempSync(join(tmpdir(), 'b3-keys-')); mockGetPath.mockReturnValue(testDir) })
  afterEach(() => { rmSync(testDir, { recursive: true, force: true }) })

  it('is closed to everyone else at start, and so is every key in it', () => {
    const olderKeysDir = join(testDir, 'keys')
    mkdirSync(olderKeysDir, { mode: 0o755 })
    chmodSync(olderKeysDir, 0o755)
    writeFileSync(join(olderKeysDir, 'older.priv.asc'), 'private key', { mode: 0o644 })

    makeKeyFilesOwnerOnly()

    expect(statSync(olderKeysDir).mode & 0o777).toBe(0o700)
    expect(statSync(join(olderKeysDir, 'older.priv.asc')).mode & 0o777).toBe(0o600)
  })
})

// The window names a key by id; an id that climbs out of the keys folder must reach no file there.
describe('a key id the app did not make', () => {
  var testDir: string
  beforeEach(() => { testDir = mkdtempSync(join(tmpdir(), 'b3-keys-')); mockGetPath.mockReturnValue(testDir) })
  afterEach(() => { rmSync(testDir, { recursive: true, force: true }) })

  it('removes no file outside the keys folder', async () => {
    await generateKey({ label: 'Only key' })
    writeFileSync(join(testDir, 'outside.meta.json'), JSON.stringify({ id: 'outside', label: 'Outside' }))

    expect(() => removeKey('../outside')).toThrow('Invalid key id')
    expect(existsSync(join(testDir, 'outside.meta.json'))).toBe(true)
  })

  it('reads no file outside the keys folder', async () => {
    await generateKey({ label: 'Only key' })
    writeFileSync(join(testDir, 'outside.priv.asc'), 'private key')
    writeFileSync(join(testDir, 'outside.meta.json'), JSON.stringify({ id: 'outside', publicKey: 'public key' }))

    expect(() => exportPrivateKey('../outside')).toThrow('Invalid key id')
    expect(() => exportPublicKey('../outside')).toThrow('Invalid key id')
  })

  it('writes no file outside the keys folder', async () => {
    await generateKey({ label: 'Only key' })
    const outsideMeta = JSON.stringify({ id: 'outside', label: 'Outside' })
    writeFileSync(join(testDir, 'outside.meta.json'), outsideMeta)

    expect(() => setPublishedAt('../outside', '2026-01-01')).toThrow('Invalid key id')
    expect(() => setKeyIcon('../outside', 'red')).toThrow('Invalid key id')
    expect(() => setAssignments('../outside', [])).toThrow('Invalid key id')
    expect(readFileSync(join(testDir, 'outside.meta.json'), 'utf8')).toBe(outsideMeta)
  })

  it('is answered as a key the app does not have', async () => {
    writeFileSync(join(testDir, 'outside.priv.asc'), 'private key')

    expect(hasPrivateKey('../outside')).toBe(false)
    await expect(hasMatchingPrivateKey('../outside')).resolves.toBe(false)
  })

  it('is left out of the key list, so the window never offers it', () => {
    mkdirSync(join(testDir, 'keys'), { recursive: true })
    writeFileSync(join(testDir, 'keys', 'planted.meta.json'), JSON.stringify({ id: '../outside', label: 'Planted' }))

    expect(listKeys()).toEqual([])
  })
})

// A meta file is named after its key. One named after a key the app does not have, but whose inner id
// names a real key, must not speak for that real key.
describe('a key meta file that names another key inside', () => {
  const PLANTED_ID = 'FEDCBA9876543210FEDCBA9876543210FEDCBA98'
  var testDir: string
  beforeEach(() => { testDir = mkdtempSync(join(tmpdir(), 'b3-keys-')); mockGetPath.mockReturnValue(testDir) })
  afterEach(() => { rmSync(testDir, { recursive: true, force: true }) })

  function plantMetaFor(realId: string): void {
    writeFileSync(join(testDir, 'keys', `${PLANTED_ID}.meta.json`), JSON.stringify({ id: realId, label: 'Planted', isDefault: true }))
  }

  it('is left out of the key list, and the real key keeps its details', async () => {
    const real = await generateKey({ label: 'Only key' })
    plantMetaFor(real.id)
    setDefault(real.id)

    expect(listKeys().map((key) => key.label)).toEqual(['Only key'])
  })

  it('is refused when changed by its file name, and the real key keeps its details', async () => {
    const real = await generateKey({ label: 'Only key' })
    plantMetaFor(real.id)
    const realMeta = readFileSync(join(testDir, 'keys', `${real.id}.meta.json`), 'utf8')

    expect(() => setPublishedAt(PLANTED_ID, '2026-01-01')).toThrow('Key details name another key')
    expect(readFileSync(join(testDir, 'keys', `${real.id}.meta.json`), 'utf8')).toBe(realMeta)
  })

  it('cannot hand the default to another key when it is removed', async () => {
    const first = await generateKey({ label: 'First key' })
    const chosen = await generateKey({ label: 'Chosen key' })
    const firstMetaPath = join(testDir, 'keys', `${first.id}.meta.json`)
    writeFileSync(firstMetaPath, JSON.stringify({ ...JSON.parse(readFileSync(firstMetaPath, 'utf8')), addedAt: '2000-01-01' }))
    setDefault(chosen.id)
    plantMetaFor(chosen.id)
    removeKey(PLANTED_ID)

    expect(listKeys().filter((key) => key.isDefault).map((key) => key.label)).toEqual(['Chosen key'])
  })

  it('cannot be made the default, and the default stays where it was', async () => {
    const real = await generateKey({ label: 'Only key' })
    plantMetaFor(real.id)

    expect(() => setDefault(PLANTED_ID)).toThrow('No such key')
    expect(listKeys().filter((key) => key.isDefault).map((key) => key.label)).toEqual(['Only key'])
  })
})
