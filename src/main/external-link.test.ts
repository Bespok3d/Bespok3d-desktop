// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi, beforeEach } from 'vitest'

const openExternal = vi.hoisted(() => vi.fn(() => Promise.resolve()))

vi.mock('electron', () => ({ shell: { openExternal } }))

import { isWebLink, openWebLink } from './external-link'

beforeEach(() => openExternal.mockClear())

// A link the OS opens can run a program (file://) or start any app that owns a scheme. Printer pages
// and plugin logs feed links into the app, so only web pages may leave it.
describe('opening a link outside the app', () => {
  it.each(['http://192.168.1.20/', 'https://bespok3d.app/docs'])('opens the web page %s', async (webLink) => {
    await openWebLink(webLink)

    expect(openExternal).toHaveBeenCalledWith(webLink)
  })

  it.each(['file:///Applications/Calculator.app', 'smb://evil/share', 'javascript:alert(1)', 'not a link', 42])(
    'refuses %s and opens nothing',
    async (otherLink) => {
      await expect(openWebLink(otherLink)).rejects.toThrow('only http and https')
      expect(openExternal).not.toHaveBeenCalled()
    },
  )

  it('tells a web link from anything else', () => {
    expect(isWebLink('HTTPS://bespok3d.app')).toBe(true)
    expect(isWebLink('ftp://bespok3d.app')).toBe(false)
  })
})
