// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { adaptersBeingEnrolled, whileEnrolling } from './enrolling-adapters'

function heldOpen(): { enrollment: Promise<void>, finish: () => void } {
  const latch = { finish: (): void => undefined }
  const enrollment = new Promise<void>((resolve) => {
    latch.finish = resolve
  })

  return { enrollment, finish: () => latch.finish() }
}

describe('whileEnrolling', () => {
  it('names the adapter in use until every enrollment with it ends', async () => {
    const first = heldOpen()
    const second = heldOpen()
    const firstRun = whileEnrolling('shared-printer', () => first.enrollment)
    const secondRun = whileEnrolling('shared-printer', () => second.enrollment)
    first.finish()
    await firstRun

    expect(adaptersBeingEnrolled()).toContain('shared-printer')
    second.finish()
    await secondRun
    expect(adaptersBeingEnrolled()).not.toContain('shared-printer')
  })

  it('stops naming the adapter when the enrollment fails', async () => {
    await expect(whileEnrolling('failing-printer', () => Promise.reject(new Error('ssh refused')))).rejects.toThrow('ssh refused')

    expect(adaptersBeingEnrolled()).not.toContain('failing-printer')
  })
})
