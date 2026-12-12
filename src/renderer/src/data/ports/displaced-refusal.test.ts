// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { displacedMovesFailure, displacedMissingSettings } from './displaced-refusal'
import { errorMessage } from '../../utils/errorMessage'

const MAINSAIL_REFUSAL = { pluginTitle: 'Mainsail', settings: 'Moonraker address' }
const SCREEN_REFUSAL = { pluginTitle: 'KlipperScreen Web', settings: 'Moonraker address' }

// A port claim can move more than one web UI, and only the first refused one was ever reported.
describe('displacedMovesFailure', () => {
  it('reports every refused moved plugin together', () => {
    const failure = displacedMovesFailure([
      { status: 'fulfilled', value: MAINSAIL_REFUSAL },
      { status: 'fulfilled', value: null },
      { status: 'fulfilled', value: SCREEN_REFUSAL },
    ])

    expect(displacedMissingSettings(errorMessage(failure))).toEqual([MAINSAIL_REFUSAL, SCREEN_REFUSAL])
  })

  it('passes any other failure through as it came when nothing was refused', () => {
    const timeout = new Error('connect ETIMEDOUT')

    expect(displacedMovesFailure([{ status: 'fulfilled', value: null }, { status: 'rejected', reason: timeout }])).toBe(timeout)
  })

  it('is null when every move landed', () => {
    expect(displacedMovesFailure([{ status: 'fulfilled', value: null }])).toBeNull()
  })
})
