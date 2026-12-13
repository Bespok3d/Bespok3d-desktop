// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { enqueueInstall, cancelQueuedInstall, takeNextInstall, isInstallQueued, queuedFor, type InstallQueue } from './queue'

function entry(printerId: string, pluginId: string, channel: 'stable' | 'rc' = 'stable') {
  return { call: { printerId, pluginId, channel } }
}

describe('install queue', () => {
  it('keeps a queue per printer, oldest first', () => {
    const queue = enqueueInstall(enqueueInstall(enqueueInstall({}, entry('u1', 'a')), entry('u1', 'b')), entry('u2', 'c'))
    expect(queuedFor(queue, 'u1').map((waiting) => waiting.call.pluginId)).toEqual(['a', 'b'])
    expect(queuedFor(queue, 'u2').map((waiting) => waiting.call.pluginId)).toEqual(['c'])
  })

  it('lets a plugin wait once: a new choice replaces the old one', () => {
    const queue = enqueueInstall(enqueueInstall({}, entry('u1', 'a', 'stable')), entry('u1', 'a', 'rc'))
    expect(queuedFor(queue, 'u1')).toHaveLength(1)
    expect(queuedFor(queue, 'u1')[0].call.channel).toBe('rc')
  })

  it('cancel removes only that plugin on that printer', () => {
    const start: InstallQueue = enqueueInstall(enqueueInstall(enqueueInstall({}, entry('u1', 'a')), entry('u1', 'b')), entry('u2', 'a'))
    const queue = cancelQueuedInstall(start, 'u1', 'a')
    expect(isInstallQueued(queue, 'u1', 'a')).toBe(false)
    expect(isInstallQueued(queue, 'u1', 'b')).toBe(true)
    expect(isInstallQueued(queue, 'u2', 'a')).toBe(true)
  })

  it('takes the oldest entry and leaves the rest', () => {
    const queue = enqueueInstall(enqueueInstall({}, entry('u1', 'a')), entry('u1', 'b'))
    const { entry: next, rest } = takeNextInstall(queue, 'u1')
    expect(next?.call.pluginId).toBe('a')
    expect(queuedFor(rest, 'u1').map((waiting) => waiting.call.pluginId)).toEqual(['b'])
    expect(takeNextInstall({}, 'u1').entry).toBeNull()
  })

  it('answers false without a printer', () => {
    expect(isInstallQueued({}, undefined, 'a')).toBe(false)
  })
})
