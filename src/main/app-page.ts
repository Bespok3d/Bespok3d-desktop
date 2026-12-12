// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { join } from 'path'
import { pathToFileURL } from 'url'
import type { BrowserWindow } from 'electron'
import { is } from '@electron-toolkit/utils'

// The one page the main window shows: the dev server during `electron-vite dev`, the built file
// otherwise. Loading it and recognising it share this module, so they can never disagree.
const DEV_SERVER_VARIABLE = 'ELECTRON_RENDERER_URL'

export function devServerUrl(): string | null {
  if (!is.dev) return null

  return process.env[DEV_SERVER_VARIABLE] ?? null
}

function builtPagePath(): string {
  return join(__dirname, '../renderer/index.html')
}

export function loadAppPage(window: BrowserWindow): void {
  const devServer = devServerUrl()
  if (devServer) return void window.loadURL(devServer)
  void window.loadFile(builtPagePath())
}

// Chromium writes a Windows drive letter in upper case and Node keeps the case the path came with,
// though both name the same drive.
const DRIVE_LETTER_PREFIX = /^\/([a-z]):/

function withUpperCaseDrive(path: string): string {
  return path.replace(DRIVE_LETTER_PREFIX, (prefix) => prefix.toUpperCase())
}

// A path whose escapes do not decode names no real file, so it cannot be the app page.
function comparablePath(pathname: string): string | null {
  try {
    return withUpperCaseDrive(decodeURIComponent(pathname))
  } catch {
    return null
  }
}

// Paths compared decoded, because Chromium and Node may escape the same character differently.
function sameFile(pageUrl: URL, builtPage: string): boolean {
  const builtPageUrl = pathToFileURL(builtPage)
  const pagePath = comparablePath(pageUrl.pathname)

  return pagePath !== null && pageUrl.host === builtPageUrl.host && pagePath === comparablePath(builtPageUrl.pathname)
}

// The origin and not the whole URL for the dev server, so the page's own routes still count; the
// exact file for the built page, because every file:// page shares one origin.
export function isAppPageUrl(pageUrl: string, devServer: string | null, builtPage: string): boolean {
  if (!URL.canParse(pageUrl)) return false
  const page = new URL(pageUrl)
  if (devServer) return page.origin === new URL(devServer).origin

  return page.protocol === 'file:' && sameFile(page, builtPage)
}

export function isAppPage(pageUrl: string): boolean {
  return isAppPageUrl(pageUrl, devServerUrl(), builtPagePath())
}
