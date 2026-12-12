// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'fs'
import { join } from 'path'
import { errorMessage } from './error-message'

// Any spelling of the copied check: spread over lines, or with a cast such as `(cause as Error).message`.
const HAND_COPIED_READER = /instanceof Error\s*\?\s*[^:?]+?\.message\s*:\s*String\(/
const THE_ONE_READER = join(__dirname, 'error-message.ts')

function mainSourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return mainSourceFiles(path)

    return /\.ts$/.test(entry.name) && !/\.test(\.helpers)?\.ts$/.test(entry.name) ? [path] : []
  })
}

describe('errorMessage', () => {
  it('reads the message of an Error and the text of anything else', () => {
    expect(errorMessage(new Error('the printer did not answer'))).toBe('the printer did not answer')
    expect(errorMessage('plain words')).toBe('plain words')
  })

  it('is the only reader: no other main process file copies it by hand', () => {
    const copies = mainSourceFiles(__dirname)
      .filter((path) => path !== THE_ONE_READER)
      .filter((path) => HAND_COPIED_READER.test(readFileSync(path, 'utf-8')))
    expect(copies).toEqual([])
  })
})
