// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi } from 'vitest'
import { pathToFileURL } from 'url'

vi.mock('@electron-toolkit/utils', () => ({ is: { dev: false } }))

import { isAppPageUrl } from './app-page'

const DEV_SERVER = 'http://localhost:5173'
const BUILT_PAGE = '/Applications/Bespok3d Desktop.app/Contents/Resources/app.asar/out/renderer/index.html'
const BUILT_PAGE_URL = pathToFileURL(BUILT_PAGE).href

describe('the app page while the dev server runs', () => {
  it('is any page the dev server serves', () => {
    expect(isAppPageUrl('http://localhost:5173/', DEV_SERVER, BUILT_PAGE)).toBe(true)
    expect(isAppPageUrl('http://localhost:5173/settings?tab=keys#top', DEV_SERVER, BUILT_PAGE)).toBe(true)
  })

  it('is not a page from another host or port', () => {
    expect(isAppPageUrl('http://localhost:5174/', DEV_SERVER, BUILT_PAGE)).toBe(false)
    expect(isAppPageUrl('https://example.com/', DEV_SERVER, BUILT_PAGE)).toBe(false)
  })
})

describe('the app page in a built app', () => {
  it('is the built file, whatever its hash or query', () => {
    expect(isAppPageUrl(BUILT_PAGE_URL, null, BUILT_PAGE)).toBe(true)
    expect(isAppPageUrl(`${BUILT_PAGE_URL}?first=1#/printers`, null, BUILT_PAGE)).toBe(true)
  })

  it('is the built file when the browser leaves a space unescaped in the path', () => {
    expect(isAppPageUrl(`file://${BUILT_PAGE}`, null, BUILT_PAGE)).toBe(true)
  })

  it('is the built file when Chromium upper-cases the Windows drive letter Node left in lower case', () => {
    expect(isAppPageUrl('file:///C:/Program%20Files/Bespok3d/out/renderer/index.html', null, '/c:/Program Files/Bespok3d/out/renderer/index.html')).toBe(true)
  })

  it('is not a local file whose path escapes do not decode, and does not throw on it', () => {
    expect(isAppPageUrl('file:///tmp/page%ZZ.html', null, BUILT_PAGE)).toBe(false)
  })

  it('is not another local file, which shares the same file:// origin', () => {
    expect(isAppPageUrl(pathToFileURL('/tmp/index.html').href, null, BUILT_PAGE)).toBe(false)
  })

  it('is not a web page, a blank page or something that is not a link', () => {
    expect(isAppPageUrl('https://example.com/index.html', null, BUILT_PAGE)).toBe(false)
    expect(isAppPageUrl('about:blank', null, BUILT_PAGE)).toBe(false)
    expect(isAppPageUrl('', null, BUILT_PAGE)).toBe(false)
  })
})
