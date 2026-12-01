// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEST_CLASSES } from './workbench'

// A class with no dot rule falls back to the plain ink color and looks like no class at all.

const HERE = dirname(fileURLToPath(import.meta.url))
const CREATE_CSS = readFileSync(join(HERE, '..', 'create.css'), 'utf8')

describe('the placement classes on the workbench', () => {
  it('offers the web interface module as a placed file', () => {
    const uiModule = DEST_CLASSES.find((destClass) => destClass.id === 'ui-module')

    expect(uiModule?.verbs).toEqual(['place'])
  })

  it('gives every class its own dot color', () => {
    const uncolored = DEST_CLASSES.filter(
      (destClass) => !CREATE_CSS.includes(`.wb-class-dot[data-c="${destClass.id}"]`),
    )

    expect(uncolored).toEqual([])
  })
})
