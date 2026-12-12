// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { WebContents } from 'electron'

const openExternal = vi.hoisted(() => vi.fn(() => Promise.resolve()))

vi.mock('electron', () => ({ shell: { openExternal } }))

import { isWebLink, openOrReportWebLink } from './external-link'

const pageState = { destroyed: false }
const send = vi.fn()
const askingPage = { send, isDestroyed: () => pageState.destroyed } as unknown as WebContents

beforeEach(() => {
  openExternal.mockClear()
  openExternal.mockImplementation(() => Promise.resolve())
  send.mockClear()
  pageState.destroyed = false
})

// A link the OS opens can run a program (file://) or start any app that owns a scheme. Printer pages
// and plugin logs feed links into the app, so only web pages may leave it.
describe('opening a link outside the app', () => {
  it.each(['http://192.168.1.20/', 'https://bespok3d.app/docs'])('opens the web page %s', async (webLink) => {
    await openOrReportWebLink(webLink, askingPage)

    expect(openExternal).toHaveBeenCalledWith(webLink)
    expect(send).not.toHaveBeenCalled()
  })

  // The old code rejected the call, and no page code caught the rejection: the user saw nothing.
  it.each(['file:///Applications/Calculator.app', 'smb://evil/share', 'javascript:alert(1)', 'not a link', 42])(
    'refuses %s, opens nothing and tells the page',
    async (otherLink) => {
      await expect(openOrReportWebLink(otherLink, askingPage)).resolves.toBeUndefined()

      expect(openExternal).not.toHaveBeenCalled()
      expect(send).toHaveBeenCalledWith('shell:link-refused', { link: String(otherLink), reason: 'not-web' })
    },
  )

  it('tells the page when the computer could not open a web link', async () => {
    openExternal.mockImplementation(() => Promise.reject(new Error('No application knows this link')))

    await expect(openOrReportWebLink('https://bespok3d.app', askingPage)).resolves.toBeUndefined()

    expect(send).toHaveBeenCalledWith('shell:link-refused', { link: 'https://bespok3d.app', reason: 'open-failed' })
  })

  it('tells nothing to a page already closed', async () => {
    pageState.destroyed = true

    await openOrReportWebLink('file:///etc/passwd', askingPage)

    expect(send).not.toHaveBeenCalled()
  })

  it('tells a web link from anything else', () => {
    expect(isWebLink('HTTPS://bespok3d.app')).toBe(true)
    expect(isWebLink('ftp://bespok3d.app')).toBe(false)
  })
})
