// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest'

import { LossWatch } from './loss-watch'

describe('loss watch', () => {
  it('keeps only the first reason, so a crash is not renamed by the teardown that follows', async () => {
    const lossWatch = new LossWatch()
    const listener = vi.fn()
    lossWatch.onLost(listener)
    lossWatch.report('renderer gone: crashed')
    lossWatch.report('window destroyed')

    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener).toHaveBeenCalledWith('renderer gone: crashed')
    await expect(lossWatch.whenLost).resolves.toBe('renderer gone: crashed')
  })

  it('replays a loss that happened before anyone listened', () => {
    const lossWatch = new LossWatch()
    const listener = vi.fn()
    lossWatch.report('renderer unresponsive')
    lossWatch.onLost(listener)

    expect(listener).toHaveBeenCalledWith('renderer unresponsive')
  })
})
