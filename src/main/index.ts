// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { app, BrowserWindow, nativeImage, screen } from 'electron'
import { join } from 'path'
import { existsSync } from 'fs'
import { APP_CHANNEL } from './channel'
import { prepareBetaProfileTransition } from './channel-transition-prompt'
import { loadAdapterCatalogue } from './adapters/catalogue-load'
import { registerIpc } from './ipc'
import { devServerUrl, loadAppPage } from './app-page'
import { openWebLink } from './external-link'
import { stopMdnsScan } from './mdns'
import { closeAllPrintStateWatches } from './daemon-client/feeds/print-state'
import { closeAllActiveWatchWatches } from './daemon-client/feeds/active-watch'
import { registerActiveWatchHandlers } from './daemon-client/active-watch-ipc'
import { closeAllPluginLogWatches } from './daemon-client/feeds/plugin-log'
import { startAutoUpdates } from './app-update'
import { installAppMenu } from './menu'
import { createSplash } from './splash'
import { leaveTheScreenAlone, runsHeadless } from './headless'
import { addLocalPackages } from './registry/local'
import { makePrinterFilesOwnerOnly } from './printers/store'
import { makeKeychainFilesOwnerOnly } from './git-host/keychain'
import { registerB3dScheme, b3dUrlsFromArgv, dispatchB3dUrl } from './protocol'
import { registerAdapterScheme } from './adapter-sandbox'
import { reportEvent, startAnalytics } from './analytics'
import { reportErrorEvent } from './analytics/errors'
import type { B3dRoute } from './protocol/url'

var mainWindow: BrowserWindow

const APP_NAME = APP_CHANNEL.appName
app.setName(APP_NAME)

// A .b3 opened from the OS (double-click on the registered file type) reaches the app two ways:
// macOS fires the 'open-file' event; Windows/Linux pass the path as a launch argument (and, if the app
// is already running, the OS starts a second instance whose argv we forward via 'second-instance').
// Early opens are queued and flushed once the renderer has loaded. local-store does the ingest; we
// only relay the result so the renderer can refresh + prompt.
const pendingDroppedFiles: string[] = []
// b3d:// URLs delivered before the renderer is ready (cold launch via a link) wait here, same as
// pendingDroppedFiles, and flush on did-finish-load.
const pendingB3dUrls: string[] = []

function b3FilesFromArgv(argv: string[]): string[] {
  return argv.filter((arg) => arg.toLowerCase().endsWith('.b3') && existsSync(arg))
}

function ingestDroppedFiles(paths: string[]): void {
  if (paths.length === 0) return
  const result = addLocalPackages(paths)
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('localStore:added', result)
}

function rendererReady(): boolean {
  return !!mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isLoading()
}

function forwardB3dRoute(route: B3dRoute): void {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('b3d:open', route)
}

function handleB3dUrls(urls: string[]): void {
  if (!rendererReady()) return void pendingB3dUrls.push(...urls)
  urls.forEach((url) => dispatchB3dUrl(url, forwardB3dRoute))
}

registerB3dScheme()
// Privileged schemes can be registered only once, before the app is ready.
registerAdapterScheme()

// macOS delivers a b3d:// link as 'open-url'; Windows/Linux pass it in argv (handled below).
app.on('open-url', (event, url) => {
  event.preventDefault()
  handleB3dUrls([url])
})

app.on('open-file', (event, filePath) => {
  event.preventDefault()
  if (mainWindow && !mainWindow.isDestroyed()) ingestDroppedFiles([filePath])
  else pendingDroppedFiles.push(filePath)
})

// One instance only: a second launch (e.g. double-clicking a .b3 while the app runs on Windows/Linux)
// forwards its argv here instead of opening a duplicate. A first launch may carry the file in argv too.
const gotSingleInstanceLock = app.requestSingleInstanceLock()
if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', (_event, argv) => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    bringToFront(mainWindow)
    ingestDroppedFiles(b3FilesFromArgv(argv))
    handleB3dUrls(b3dUrlsFromArgv(argv))
  })
  pendingDroppedFiles.push(...b3FilesFromArgv(process.argv))
  pendingB3dUrls.push(...b3dUrlsFromArgv(process.argv))
}

app.setAboutPanelOptions({ applicationName: APP_NAME, applicationVersion: app.getVersion() })

const PREFERRED_WIDTH = 1280

function bringToFront(win: BrowserWindow): void {
  if (runsHeadless()) return
  if (win.isMinimized()) win.restore()
  win.focus()
}

function createWindow(splash: BrowserWindow): void {
  const iconPath = join(__dirname, '../../resources/icons/icon.png')
  const workArea = screen.getPrimaryDisplay().workArea
  const width = Math.min(PREFERRED_WIDTH, workArea.width)
  const win = new BrowserWindow({
    width,
    height: workArea.height,
    x: workArea.x + Math.round((workArea.width - width) / 2),
    y: workArea.y,
    minWidth: 900,
    minHeight: 600,
    show: false,
    titleBarStyle: 'hiddenInset',
    icon: iconPath,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      backgroundThrottling: false,
    },
  })

  mainWindow = win

  win.on('ready-to-show', () => {
    splash.destroy()
    if (!runsHeadless()) win.show()
  })

  // Flush anything queued before the renderer was ready (cold launch via Finder or a b3d:// link).
  win.webContents.on('did-finish-load', () => {
    ingestDroppedFiles(pendingDroppedFiles.splice(0))
    pendingB3dUrls.splice(0).forEach((url) => dispatchB3dUrl(url, forwardB3dRoute))
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    openWebLink(url).catch((refused: unknown) => console.warn(String(refused)))

    return { action: 'deny' }
  })

  loadAppPage(win)
  if (devServerUrl() && !runsHeadless()) win.webContents.openDevTools({ mode: 'detach' })
}

// An automated test launch is a harness measuring itself, and its events would be noise in the same
// numbers a person's use of the app makes. The harness drives the REAL packaged binary, so nothing
// else would tell it apart from a user's install: it sets B3D_AUTOMATED_RUN to say so.
//
// A run from a working copy IS counted, apart, under its own name, so the project can see its own
// activity without it being read as somebody's install. That separation is made once, here.
function runIsWorthCounting(): boolean {
  return !process.env.B3D_AUTOMATED_RUN
}

// A crash the app never hears about is a crash nobody fixes. The monitor form is what makes this
// safe: it runs ALONGSIDE whatever the app already does with a crash instead of replacing it, so the
// error dialog still appears and a run that used to end still ends. An ordinary handler would do the
// opposite, keeping alive a process that was dying. It also sees an unhandled promise rejection, so
// both halves of a break are covered once each rather than twice.
function reportCrashToUsage(thrown: unknown): void {
  reportErrorEvent(thrown, 'main-process')
}

async function onAppReady(): Promise<void> {
  if (!gotSingleInstanceLock) return
  leaveTheScreenAlone()

  const canOpenStaging = await prepareBetaProfileTransition(APP_CHANNEL.transitionFromProfile, app.getPath('userData'))
  if (!canOpenStaging) {
    app.quit()

    return
  }

  const iconPath = join(__dirname, '../../resources/icons/icon.png')
  const icon = nativeImage.createFromPath(iconPath)
  if (!icon.isEmpty() && process.platform === 'darwin' && app.dock) {
    app.dock.setIcon(icon)
  }

  startAnalytics({
    projectToken: __ANALYTICS_PROJECT_TOKEN__,
    appVersion: app.getVersion(),
    countThisRun: runIsWorthCounting(),
    releaseRun: app.isPackaged,
    systemLanguage: app.getLocale(),
  })
  // Armed the moment reporting is, and before any window exists, so nothing can break unheard.
  process.on('uncaughtExceptionMonitor', reportCrashToUsage)
  // The whole reason this exists: how many installs are running. Sent once per start, from the one
  // place the app starts, so it cannot be missed by a window closing or double-counted by one opening.
  reportEvent('app_launched', {})
  makePrinterFilesOwnerOnly()
  makeKeychainFilesOwnerOnly()
  // Filled before any IPC handler can be asked for an adapter.
  await loadAdapterCatalogue()
  registerIpc(() => mainWindow)
  registerActiveWatchHandlers(() => mainWindow)
  installAppMenu(() => mainWindow)
  startAutoUpdates(() => mainWindow)
  createWindow(createSplash(APP_NAME))
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow(createSplash(APP_NAME))
  })
}

app.whenReady().then(onAppReady)

app.on('window-all-closed', () => {
  stopMdnsScan()
  closeAllPrintStateWatches()
  closeAllActiveWatchWatches()
  closeAllPluginLogWatches()
  if (process.platform !== 'darwin') app.quit()
})
