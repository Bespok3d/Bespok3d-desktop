// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { WebContents } from 'electron'

const openExternal = vi.hoisted(() => vi.fn(() => Promise.resolve()))

vi.mock('electron', () => ({ shell: { openExternal } }))

import { isOpenableLink, openOrReportLink } from './external-link'

const pageState = { destroyed: false }
const send = vi.fn()
const askingPage = { send, isDestroyed: () => pageState.destroyed } as unknown as WebContents

beforeEach(() => {
  openExternal.mockClear()
  openExternal.mockImplementation(() => Promise.resolve())
  send.mockClear()
  pageState.destroyed = false
})

const OPENABLE_LINKS = [
  'http://192.168.1.20/',
  'https://bespok3d.app/docs',
  'mailto:support@bespok3d.app',
  'mailto:support@bespok3d.app?Subject=Printer%20help&body=Hello',
]
// A network share, and a mail link that would attach a file from the computer, are refused too.
const REFUSED_LINKS = [
  'smb://evil/share',
  'file://nas/share/setup.txt',
  'mailto:x@evil.example?attach=/Users/me/.ssh/id_ed25519',
  'javascript:alert(1)',
  'not a link',
  42,
]

// A link the OS opens can run a program (file://) or start any app that owns a scheme. Printer pages
// and plugin logs feed links into the app, so only web pages and mail links may leave it.
describe('opening a link outside the app', () => {
  it.each(OPENABLE_LINKS)('opens %s', async (openableLink) => {
    await openOrReportLink(openableLink, askingPage)

    expect(openExternal).toHaveBeenCalledWith(openableLink)
    expect(send).not.toHaveBeenCalled()
  })

  // The old code rejected the call, and no page code caught the rejection: the user saw nothing.
  it.each(REFUSED_LINKS)(
    'refuses %s, opens nothing and tells the page',
    async (otherLink) => {
      await expect(openOrReportLink(otherLink, askingPage)).resolves.toBeUndefined()

      expect(openExternal).not.toHaveBeenCalled()
      expect(send).toHaveBeenCalledWith('shell:link-refused', { link: String(otherLink), reason: 'not-allowed' })
    },
  )

  it('tells the page when the computer could not open a web link', async () => {
    openExternal.mockImplementation(() => Promise.reject(new Error('No application knows this link')))

    await expect(openOrReportLink('https://bespok3d.app', askingPage)).resolves.toBeUndefined()

    expect(send).toHaveBeenCalledWith('shell:link-refused', { link: 'https://bespok3d.app', reason: 'open-failed' })
  })

  it('tells nothing to a page already closed', async () => {
    pageState.destroyed = true

    await openOrReportLink('smb://evil/share', askingPage)

    expect(send).not.toHaveBeenCalled()
  })

  it('tells a link it may open from anything else', () => {
    expect(isOpenableLink('HTTPS://bespok3d.app')).toBe(true)
    expect(isOpenableLink('ftp://bespok3d.app')).toBe(false)
  })
})

// The built page is a file, so a relative link in a markdown text arrives as a file:// link. The bell
// showed a refusal for each such click, for a link that was never meant to leave the app.
describe('a link to a file, such as a relative link in a text the app shows', () => {
  it.each([
    'file:///Applications/Bespok3d.app/Contents/Resources/app.asar/out/renderer/docs/setup.md',
    'file:///Applications/Bespok3d.app/Contents/Resources/app.asar/out/renderer/index.html#install',
    'file:///Applications/Calculator.app',
  ])('opens nothing and tells nothing for %s', async (fileLink) => {
    await openOrReportLink(fileLink, askingPage)

    expect(openExternal).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
  })
})
