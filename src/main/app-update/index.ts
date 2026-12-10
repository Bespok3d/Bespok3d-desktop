// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { app, shell, type BrowserWindow } from 'electron'
import { autoUpdater, type UpdateInfo, type ProgressInfo } from 'electron-updater'
import { writeFileSync } from 'fs'
import { join } from 'path'
import { reportEvent } from '../analytics'
import { loadSettings, saveSettings, type RepoCoords } from '../settings'
import { APP_CHANNEL, releaseRepository } from '../channel'
import { autoUpdateFeed } from './feed'
import type { ReleaseInfo } from '../git-host/connector'
import { offerSameVersionRebuilds, recordDownloadedBuild, recordFirstBuild, recordLandedBuild } from './same-version-rebuild'
import { updateProblemFromError, type UpdateProblem } from './problem'
import { readPublishedReleases, fetchReleaseInstallers, downloadPublicAsset, isReleasePageUrl } from './public-releases'
import { checkIntervalMs, pickPlatformAsset, type UpdateFrequency } from './schedule'
import {
  updateStrategyForPlatform,
  autoInstallPayload,
  manualUpdatePayload,
  newestChannelRelease,
  installedChannelRelease,
  toReleaseRows,
  type UpdateAvailablePayload,
  type AppReleaseListing,
} from './view'

var listenersWired = false
var pollHandle: ReturnType<typeof setInterval> | null = null
var appliedVersion: string | null = null

export interface RollbackResult {
  outcome: 'installer' | 'page'
}

// The release repo testers update from. Baked like the registry's OFFICIAL_REMOTE so a stale
// settings.json can never drop it; settings.appUpdateRepo overrides it for a custom build.
type WindowGetter = () => BrowserWindow

function resolveAppRepo(): RepoCoords | null {
  return loadSettings().appUpdateRepo ?? releaseRepository(APP_CHANNEL)
}

// Windows/Linux can auto-install via electron-updater; an unsigned, dmg-only macOS build cannot, and
// neither can a sandboxed Flatpak install, so both fall back to the manual open-download flow.
function autoInstallSupported(): boolean {
  return updateStrategyForPlatform(process.platform, process.env.FLATPAK_ID) === 'autoInstall'
}

function sendToRenderer(getMainWindow: WindowGetter, channel: string, payload: unknown): void {
  getMainWindow().webContents.send(channel, payload)
}

// One shape for every way a check can fail, whichever half of the update path raised it: the reader's
// own three answers and electron-updater's free text both arrive as a problem the renderer can put a
// sentence in front of, with the original wording kept for the log and the modal's technical note.
function sendProblem(getMainWindow: WindowGetter, problem: UpdateProblem, detail: string): void {
  console.warn(`[updater] ${detail}`)
  sendToRenderer(getMainWindow, 'app-update:error', { problem, detail })
}

function reportError(getMainWindow: WindowGetter, error: Error): void {
  sendProblem(getMainWindow, updateProblemFromError(error), String(error))
}

// The published release for the incoming version, so the modal can show the same notes the Update
// pane does (independent of electron-updater's releaseNotes) and offer the release page as a manual
// fallback when the in-app download stalls.
async function matchingRelease(version: string): Promise<{ body: string; url: string } | null> {
  const appRepo = resolveAppRepo()
  if (!appRepo) return null
  const { releases } = await readPublishedReleases(appRepo)
  const release = releases.find((entry) => entry.tag.replace(/^v/, '') === version)

  return release ? { body: release.body, url: release.url } : null
}

async function emitAvailable(getMainWindow: WindowGetter, updateInfo: UpdateInfo): Promise<void> {
  const settings = loadSettings()
  const base = autoInstallPayload(updateInfo)
  const release = await matchingRelease(updateInfo.version)
  const payload: UpdateAvailablePayload = {
    ...base,
    releaseNotesMarkdown: release?.body || base.releaseNotesMarkdown,
    releaseUrl: release?.url,
    autoDownload: settings.appUpdateAutoDownload,
    installOnQuit: settings.appUpdateInstallOnQuit,
  }
  sendToRenderer(getMainWindow, 'app-update:available', payload)
}

// checkForUpdates (not ...AndNotify) so the renderer owns the notification, not Squirrel. Wired once.
function wireListeners(getMainWindow: WindowGetter): void {
  if (listenersWired) return
  listenersWired = true
  recordLandedBuild()
  offerSameVersionRebuilds()
  autoUpdater.on('update-available', (updateInfo: UpdateInfo) => { void emitAvailable(getMainWindow, updateInfo) })
  autoUpdater.on('update-not-available', (updateInfo: UpdateInfo) => {
    recordFirstBuild(updateInfo)
    sendToRenderer(getMainWindow, 'app-update:none', app.getVersion())
  })
  autoUpdater.on('download-progress', (progress: ProgressInfo) =>
    sendToRenderer(getMainWindow, 'app-update:progress', progress.percent))
  autoUpdater.on('update-downloaded', (updateInfo: UpdateInfo) => {
    recordDownloadedBuild(updateInfo)
    sendToRenderer(getMainWindow, 'app-update:downloaded', updateInfo.version)
  })
  autoUpdater.on('error', (error: Error) => reportError(getMainWindow, error))
}

function applyPreferences(): void {
  const settings = loadSettings()
  autoUpdater.autoDownload = settings.appUpdateAutoDownload
  autoUpdater.autoInstallOnAppQuit = settings.appUpdateInstallOnQuit
  autoUpdater.allowPrerelease = true
  // A release asset download 302-redirects to a storage host. The differential downloader (Windows
  // NSIS / Linux AppImage) issues per-block HTTP range requests against that redirect target and
  // stalls SILENTLY there (no error event), freezing the progress bar partway. Forcing a full-file
  // download trades extra bytes for a path that actually completes.
  autoUpdater.disableDifferentialDownload = true
}

// True when an app repo is configured. Also sets the feed once, wires listeners once, and re-applies
// the user's preferences each call so reconfigure takes effect live.
function ensureConfigured(getMainWindow: WindowGetter): boolean {
  if (!resolveAppRepo()) return false
  if (!autoInstallSupported()) return true
  if (!listenersWired) {
    wireListeners(getMainWindow)
  }
  applyPreferences()

  return true
}

interface UpdateRead {
  appRepo: RepoCoords | null
  releases: ReleaseInfo[]
  release: ReleaseInfo | null
  problem: UpdateProblem | null
}

async function readApplicableUpdate(): Promise<UpdateRead> {
  const appRepo = resolveAppRepo()
  if (!appRepo) return { appRepo, releases: [], release: null, problem: null }
  const { releases, problem } = await readPublishedReleases(appRepo)
  if (problem) return { appRepo, releases, release: null, problem }

  return { appRepo, releases, release: newestChannelRelease(releases, app.getVersion(), APP_CHANNEL.buildFlavor), problem: null }
}

function reportNoUpdateRead(getMainWindow: WindowGetter, updateRead: UpdateRead): boolean {
  if (updateRead.problem) {
    sendProblem(getMainWindow, updateRead.problem, `Could not read the release list from github.com (${updateRead.problem})`)

    return true
  }
  if (updateRead.release) return false

  sendToRenderer(getMainWindow, 'app-update:none', app.getVersion())

  return true
}

async function checkManualUpdate(getMainWindow: WindowGetter): Promise<void> {
  const updateRead = await readApplicableUpdate()
  if (reportNoUpdateRead(getMainWindow, updateRead) || !updateRead.release) return

  sendToRenderer(getMainWindow, 'app-update:available', manualUpdatePayload(updateRead.release))
}

async function runCheck(getMainWindow: WindowGetter): Promise<unknown> {
  if (!autoInstallSupported()) return checkManualUpdate(getMainWindow)
  const versionRead = await readApplicableUpdate()
  // No newer version: the running version's own release is still read, a rebuild may sit there.
  const release = versionRead.release ?? installedChannelRelease(versionRead.releases, app.getVersion(), APP_CHANNEL.buildFlavor)
  const updateRead = { ...versionRead, release }
  if (reportNoUpdateRead(getMainWindow, updateRead) || !updateRead.release || !updateRead.appRepo) return
  autoUpdater.channel = APP_CHANNEL.updateChannel
  autoUpdater.setFeedURL(autoUpdateFeed(updateRead.appRepo, updateRead.release.tag)!)

  return autoUpdater.checkForUpdates()
}

function schedulePoll(getMainWindow: WindowGetter, frequency: UpdateFrequency): void {
  if (pollHandle) clearInterval(pollHandle)
  pollHandle = null
  const interval = checkIntervalMs(frequency)
  if (!interval) return
  pollHandle = setInterval(() => runCheck(getMainWindow).catch((error) => reportError(getMainWindow, error)), interval)
}

// Check for an app update on launch and on a schedule. No-op only when no app repo is resolvable;
// being signed out of GitHub changes nothing, because the release stream is public.
export function startAutoUpdates(getMainWindow: WindowGetter): void {
  recordRunVersion()
  if (!ensureConfigured(getMainWindow)) return
  const frequency = loadSettings().appUpdateFrequency
  if (frequency !== 'manual') runCheck(getMainWindow).catch((error) => reportError(getMainWindow, error))
  schedulePoll(getMainWindow, frequency)
}

// A check the user asked for always gets an answer: a build with no release feed says so, so a screen
// waiting on the result can offer the website instead of waiting forever.
export function checkForUpdatesNow(getMainWindow: WindowGetter): void {
  if (!ensureConfigured(getMainWindow)) return sendProblem(getMainWindow, 'noFeed', 'This build has no release feed to check')
  runCheck(getMainWindow).catch((error) => reportError(getMainWindow, error))
}

export function reconfigureUpdates(getMainWindow: WindowGetter): void {
  if (!ensureConfigured(getMainWindow)) return
  schedulePoll(getMainWindow, loadSettings().appUpdateFrequency)
}

export function downloadAppUpdate(): void {
  autoUpdater.downloadUpdate()
}

export function installAppUpdate(): void {
  autoUpdater.quitAndInstall()
}

// The address of a release page is read out of the release feed, so it is a remote answer and this is
// where it reaches the machine. Anything but a web page is refused here as well as where the feed is
// read, because this is the door: the machine opens whatever it has registered for the scheme it is
// handed, and a download button is not allowed to be a way to start something on the owner's machine.
export function openAppDownloadPage(url: string): void {
  if (!isReleasePageUrl(url)) {
    console.warn(`[updater] refused to open "${url}": that is not the address of a release page`)

    return
  }
  shell.openExternal(url)
}

// The version history, plus why it is empty when it is. Never rejects: a pane that cannot list
// versions still has something true to say, and a rejected call would only reach the user as the
// remote-method wording the IPC layer wraps it in.
export async function listAppReleases(): Promise<AppReleaseListing> {
  const appRepo = resolveAppRepo()
  if (!appRepo) return { releases: [], problem: null }
  const { releases, problem } = await readPublishedReleases(appRepo)

  return { releases: toReleaseRows(releases, app.getVersion()), problem }
}

// Manual rollback: download the chosen release's installer for this platform and hand it to the OS
// (the NSIS exe / dmg reinstalls in place). With no matching installer, open the release page instead.
export async function rollbackToRelease(tag: string): Promise<RollbackResult> {
  const appRepo = resolveAppRepo()
  if (!appRepo) throw new Error('This app channel has no published release repository')
  const { releases } = await readPublishedReleases(appRepo)
  const release = releases.find((entry) => entry.tag === tag)
  // Only reachable when the list the user picked from has since stopped being readable, so the
  // sentence says that rather than accusing the version of not existing.
  if (!release) throw new Error(`Version ${tag} is no longer listed on github.com`)
  const installers = await fetchReleaseInstallers(appRepo, tag, process.platform, process.arch, APP_CHANNEL.updateChannel)
  const asset = pickPlatformAsset(installers, process.platform, process.arch)
  if (!asset) {
    openAppDownloadPage(release.url)

    return { outcome: 'page' }
  }
  const installerPath = join(app.getPath('temp'), asset.name)
  writeFileSync(installerPath, await downloadPublicAsset(asset.downloadUrl))
  const openError = await shell.openPath(installerPath)
  if (openError) throw new Error(openError)

  return { outcome: 'installer' }
}

// Detect that the app version changed since the last run (an update applied or a rollback finished),
// remembering it once so the UI can confirm it, then record the running version for next time.
export function recordRunVersion(): void {
  const current = app.getVersion()
  const previous = loadSettings().lastRunVersion
  if (previous && previous !== current) noteVersionChange(previous, current)
  saveSettings({ lastRunVersion: current })
}

// The one place that decides the version moved, so the confirmation the user sees and the usage event
// can never disagree. A first run has no previous version and therefore reaches neither: a brand-new
// install is never counted as an update. A rollback lands here too, and previous_version is what says
// which way it went.
function noteVersionChange(previous: string, current: string): void {
  appliedVersion = current
  reportEvent('app_updated', { previous_version: previous })
}

// Returns the version we landed on if it changed since last run, once, then clears it.
export function consumeAppliedUpdate(): string | null {
  const result = appliedVersion
  appliedVersion = null

  return result
}
