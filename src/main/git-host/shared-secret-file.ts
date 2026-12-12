// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { app } from 'electron'
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto'
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs'
import { join } from 'path'
import { OWNER_ONLY_FILE_MODE, ownerOnlyFolder } from '../owner-only-files'
import { sharedFileKey } from './machine-key'
import { ABSENT, UNREADABLE, found } from './secret-store'
import type { SecretRead, SecretStore } from './secret-store'

// One encrypted file beside the folders of every Bespok3d version (live, Staging, Dev), so each of
// them reads the same sign-in. Each secret is sealed on its own with AES-256-GCM, its name bound in as
// associated data, so a secret moved under another name fails to open.
const SHARED_FOLDER_NAME = 'Bespok3d Shared'
const SHARED_FILE_NAME = 'secrets.json'
const CIPHER = 'aes-256-gcm'
const IV_BYTES = 12
const AUTH_TAG_BYTES = 16
const FORMAT_VERSION = 1

interface SealedSecret {
  iv: string
  tag: string
  data: string
}

type SealedSecrets = Record<string, unknown>
type FileContents =
  | { kind: 'absent' }
  | { kind: 'readable'; entries: SealedSecrets }
  | { kind: 'damaged' }
  | { kind: 'newer' }

function sharedFolderPath(): string {
  return join(app.getPath('appData'), SHARED_FOLDER_NAME)
}

function sharedFilePath(): string {
  return join(sharedFolderPath(), SHARED_FILE_NAME)
}

function isPlainObject(candidate: unknown): candidate is Record<string, unknown> {
  return typeof candidate === 'object' && candidate !== null && !Array.isArray(candidate)
}

function isSealedSecret(candidate: unknown): candidate is SealedSecret {
  if (!isPlainObject(candidate)) return false

  return [candidate.iv, candidate.tag, candidate.data].every((field) => typeof field === 'string')
}

function isNewerFormat(parsed: Record<string, unknown>): boolean {
  return typeof parsed.version === 'number' && parsed.version > FORMAT_VERSION
}

function parsedContents(fileText: string): FileContents {
  const parsed: unknown = JSON.parse(fileText)
  if (isPlainObject(parsed) && isNewerFormat(parsed)) return { kind: 'newer' }
  if (!isPlainObject(parsed) || parsed.version !== FORMAT_VERSION || !isPlainObject(parsed.entries)) return { kind: 'damaged' }

  return { kind: 'readable', entries: parsed.entries }
}

function readContents(): FileContents {
  if (!existsSync(sharedFilePath())) return { kind: 'absent' }
  try {
    return parsedContents(readFileSync(sharedFilePath(), 'utf8'))
  } catch {
    return { kind: 'damaged' }
  }
}

function seal(key: string, value: string): SealedSecret {
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv(CIPHER, sharedFileKey(), iv, { authTagLength: AUTH_TAG_BYTES }).setAAD(Buffer.from(key, 'utf8'))
  const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])

  return { iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') }
}

// A wrong key, a changed name or a changed byte all fail the authentication tag. A machine whose key
// cannot be worked out is not a broken secret, so that failure is thrown, not reported as unreadable.
function unseal(key: string, sealed: SealedSecret): SecretRead {
  const fileKey = sharedFileKey()
  try {
    const decipher = createDecipheriv(CIPHER, fileKey, Buffer.from(sealed.iv, 'base64'), { authTagLength: AUTH_TAG_BYTES })
    decipher.setAAD(Buffer.from(key, 'utf8')).setAuthTag(Buffer.from(sealed.tag, 'base64'))

    return found(Buffer.concat([decipher.update(Buffer.from(sealed.data, 'base64')), decipher.final()]).toString('utf8'))
  } catch {
    return UNREADABLE
  }
}

function sealedEntry(entries: SealedSecrets, key: string): SecretRead {
  if (!Object.hasOwn(entries, key)) return ABSENT
  const entry = entries[key]

  return isSealedSecret(entry) ? unseal(key, entry) : UNREADABLE
}

// A damaged file, or one in a newer version's format, holds nothing this version can read, so every
// secret counts as one to sign in again for.
function read(key: string): SecretRead {
  const contents = readContents()
  if (contents.kind === 'absent') return ABSENT
  if (contents.kind !== 'readable') return UNREADABLE

  return sealedEntry(contents.entries, key)
}

function readableEntries(): SealedSecrets {
  const contents = readContents()

  return contents.kind === 'readable' ? contents.entries : {}
}

// A newer Bespok3d version may keep secrets this one cannot see in the file, so it is never rewritten
// here: that would delete them.
function writableEntries(): SealedSecrets {
  const contents = readContents()
  if (contents.kind === 'newer') throw new Error('The shared sign-in file was saved by a newer Bespok3d version. Update this version to change it.')

  return contents.kind === 'readable' ? contents.entries : {}
}

// Written beside the file and renamed over it, so another Bespok3d version reading at the same moment
// sees the old file or the new one, never half of one.
function writeEntries(entries: SealedSecrets): void {
  ownerOnlyFolder(sharedFolderPath())
  const partialPath = `${sharedFilePath()}.${process.pid}.tmp`
  try {
    writeFileSync(partialPath, JSON.stringify({ version: FORMAT_VERSION, entries }, null, 2), { mode: OWNER_ONLY_FILE_MODE })
    renameSync(partialPath, sharedFilePath())
  } finally {
    rmSync(partialPath, { force: true })
  }
}

function write(key: string, value: string): void {
  writeEntries({ ...writableEntries(), [key]: seal(key, value) })
}

// A damaged file is rewritten without the key too, so signing out clears the broken sign-in.
function remove(key: string): void {
  const damaged = readContents().kind === 'damaged'
  const entries = writableEntries()
  if (!damaged && !Object.hasOwn(entries, key)) return
  writeEntries(Object.fromEntries(Object.entries(entries).filter(([storedKey]) => storedKey !== key)))
}

function storedKeys(): string[] {
  return Object.keys(readableEntries())
}

export const sharedSecretFile: SecretStore = { read, write, remove, storedKeys }
