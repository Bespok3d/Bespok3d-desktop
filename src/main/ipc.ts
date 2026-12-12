// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { dialog, type BrowserWindow } from 'electron'
import { handleFromApp, onFromApp } from './app-ipc'
import { openOrReportWebLink } from './external-link'
import { checkSsh, enrollPrinter } from './enrollment'
import type { PrinterLogin } from './printers/ssh-login'
import { requestCancel } from './ops/cancel-requests'
import { listAdapters } from './adapters/catalogue'
import { registerAdapterHandlers } from './adapters/adapter-ipc'
import { refreshAdapterCatalogue } from './adapters/catalogue-refresh'
import { loadSettings, saveSettings, setSourceEnabled, setChannelEnabled } from './settings'
import type { ReleaseChannel } from './settings'
import type { AppSettings } from './settings'
import { registerKeyHandlers } from './keys-ipc'
import { savePrinter, loadPrinters, loadPublicPrinters, updatePrinter, removePrinter, withoutAccessFact, pingPrinter, sshLoginAnswers, resolveLiveAddress } from './printers'
import type { PublicPrinterRecord } from './printers'
import { setAddressResolver, askPrinterToReach } from './daemon-client/client'
import { expectedDaemonVersion } from './daemon-client/expected-version'
import { watchPrintState, unwatchPrintState } from './daemon-client/feeds/print-state'
import { startMdnsScan, stopMdnsScan } from './mdns'
import { activeConnector, readSettings, writeSettings } from './git-host'
import { encryptionAvailable } from './git-host/keychain'
import { registerSecretHandlers } from './git-host/secrets-ipc'
import type { ConnectionRequest } from './git-host/connector'
import { checkDaemonRecord } from './daemon-client/status'
import { registerPrinterOperationHandlers } from './ops/printer-ops'
import { registerAccessHandlers } from './ops/access-ops'
import { runEnrollmentAlone } from './ops/token-write-lock'
import { checkWriteLayer } from './ops/write-layer'
import { registerStoreHandlers } from './store/handlers'
import { reportRenderFailure } from './analytics/errors'
import { setAnalyticsConsent, usageReportingConsent } from './analytics/consent'
import { runStoreUninstall } from './store/uninstall'
import { freshestListedVersion } from './store/listed-version'
import { buildSession } from './dev-tools/patch-engine'
import { applyPatch } from './dev-tools/patch-apply'
import type { ApplyRequest } from './dev-tools/types'
import { loadCatalog } from './registry'
import type { Catalog } from './registry'
import { markSystemPackages } from './compat/system-packages'
import { stampOfferedSystemVersions } from './registry/offered-versions'
import { offerListingRefresh } from './registry/listing-freshness'
import { refreshListing } from './registry/listing-refresh'
import { readAssetStat, readReleaseDoc } from './registry/asset-read'
import { addLocalPackages, readLocalDoc, removeLocalPackage, userLocalSourceUrl } from './registry/local'
import {
  installAppUpdate,
  openAppDownloadPage,
  checkForUpdatesNow,
  downloadAppUpdate,
  reconfigureUpdates,
  listAppReleases,
  rollbackToRelease,
  consumeAppliedUpdate,
} from './app-update'
import { openBespok3dWebsite } from './app-update/website'
export type { PluginProgressEvent } from './store/progress'

// A private key lives in ~/.ssh, a hidden folder the picker would not show on its own.
async function pickKeyFile(): Promise<string | null> {
  const picked = await dialog.showOpenDialog({ properties: ['openFile', 'showHiddenFiles'] })

  return picked.canceled ? null : picked.filePaths[0] ?? null
}

function registerPrinterHandlers(getMainWindow: () => BrowserWindow): void {
  handleFromApp('printers:load', () => loadPublicPrinters())
  handleFromApp('printers:save', (_ev, record: PublicPrinterRecord) => savePrinter(withoutAccessFact(record)))
  // Field-level merge so a renderer write touches only the named fields and can never clobber a
  // daemon credential it does not hold. Returns nothing: the merged record carries the secrets, and
  // the renderer updates its own state optimistically.
  handleFromApp('printers:patch', (_ev, id: string, fields: Partial<PublicPrinterRecord>): void => { updatePrinter(id, withoutAccessFact(fields)) })
  handleFromApp('printers:remove', (_ev, id) => removePrinter(id))
  handleFromApp('printers:ping', (_ev, ip) => pingPrinter(ip))
  handleFromApp('printers:checkSshOpen', (_ev, printerId: string, ip: string) => sshLoginAnswers(printerId, ip))
  // Any address a person typed into a plugin's config, checked before it is sent, from the printer
  // that will use it.
  handleFromApp('net:askPrinterToReach', (_ev, printerId: string, address: string) => askPrinterToReach(printerId, address))
  handleFromApp('printers:checkWriteLayer', (_ev, printerId: string) => checkWriteLayer(printerId))
  handleFromApp('printers:checkDaemon', (_ev, printerId: string) => checkDaemonRecord(printerId))
  handleFromApp('printers:watchPrintState', (_ev, printerId: string) =>
    watchPrintState(printerId, (event) => {
      const win = getMainWindow()
      if (win && !win.isDestroyed()) win.webContents.send('printer:printState', event)
    })
  )
  handleFromApp('printers:unwatchPrintState', (_ev, printerId: string) => unwatchPrintState(printerId))
  handleFromApp('printers:checkSsh', (_ev, ip: string, login: PrinterLogin) => checkSsh(ip, login))
  handleFromApp('printers:pickKeyFile', () => pickKeyFile())
  handleFromApp('printers:cancelOp', (_ev, printerId: string) => requestCancel(printerId))
  handleFromApp(
    'printers:enroll',
    async (_ev, printerId: string, ip: string, adapterId: string, login: PrinterLogin, retryFromStepId?: string, forced?: boolean) => {
      const result = await runEnrollmentAlone(printerId, () =>
        enrollPrinter(getMainWindow(), printerId, ip, adapterId, login, retryFromStepId, forced))
      // Record the true daemon version (and installed list / drift) right away instead of waiting for
      // the first status ping. Reuses the bounded status fetch; a no-op if the daemon is unreachable.
      await checkDaemonRecord(printerId).catch(() => undefined)

      return result
    }
  )
}

function registerGitHostHandlers(): void {
  handleFromApp('git-host:settings', () => readSettings())
  handleFromApp('git-host:settings:write', (_ev, settings) => writeSettings(settings))
  handleFromApp('git-host:isConnected', () => activeConnector().isConnected())
  handleFromApp('git-host:storageEncrypted', () => encryptionAvailable())
  handleFromApp('git-host:getTokenInfo', () => activeConnector().getTokenInfo())
  handleFromApp('git-host:getAccount', () => activeConnector().getAccount())
  handleFromApp('git-host:beginConnect', (_ev, pat?: string) => activeConnector().beginConnect(pat))
  handleFromApp('git-host:waitForAuth', (_ev, request: ConnectionRequest) => activeConnector().waitForAuthorization(request))
  handleFromApp('git-host:disconnect', () => activeConnector().disconnect())
  handleFromApp('git-host:createRepo', (_ev, name: string, description: string, isPrivate?: boolean, owner?: string) =>
    activeConnector().createRepo(name, description, isPrivate, owner)
  )
  handleFromApp('git-host:listRepos', () => activeConnector().listRepos())
  handleFromApp('git-host:listOrgs', () => activeConnector().listOrgs())
  handleFromApp('git-host:getFile', (_ev, owner: string, repo: string, path: string) => activeConnector().getFile({ owner, repo }, path))
  handleFromApp('git-host:putFile', (_ev, owner: string, repo: string, path: string, content: string, message: string, sha?: string) =>
    activeConnector().putFile({ owner, repo }, path, content, message, sha)
  )
  handleFromApp('git-host:deleteFile', (_ev, owner: string, repo: string, path: string, message: string, sha: string) =>
    activeConnector().deleteFile({ owner, repo }, path, message, sha)
  )
  handleFromApp('git-host:openPr', (_ev, owner: string, repo: string, opts) => activeConnector().openPullRequest({ owner, repo }, opts))
  handleFromApp('git-host:createRelease', (_ev, owner: string, repo: string, opts) => activeConnector().createRelease({ owner, repo }, opts))
  handleFromApp('git-host:uploadAsset', (_ev, owner: string, repo: string, releaseId: string, name: string, data: Uint8Array) =>
    activeConnector().uploadReleaseAsset({ owner, repo }, releaseId, name, Buffer.from(data.buffer, data.byteOffset, data.byteLength))
  )
  handleFromApp('git-host:publishRelease', (_ev, owner: string, repo: string, releaseId: string) => activeConnector().publishRelease({ owner, repo }, releaseId))
  handleFromApp('git-host:listReleases', (_ev, owner: string, repo: string) => activeConnector().listReleases({ owner, repo }))
}

// The ONE catalog the renderer is ever handed: every path that returns it comes through here, so the
// daemon and jinni entries cannot be marked on one route and left plain on another. It is also where
// what the lists offer for that machinery is written down, because this is the one place that knows
// which entries are machinery: the daemon's own name plus every registered adapter's jinni package.
// The adapter catalogue is refreshed beside it, so the machinery marked is what the lists offer now.
async function catalogForRenderer(): Promise<Catalog> {
  const [pluginCatalog] = await Promise.all([loadCatalog(), refreshAdapterCatalogue()])
  const catalog = markSystemPackages(pluginCatalog, listAdapters())
  stampOfferedSystemVersions(catalog.plugins)

  return catalog
}

function registerRegistryHandlers(): void {
  handleFromApp('registry:catalog', () => catalogForRenderer())
  handleFromApp('registry:setSourceEnabled', (_event, url: string, enabled: boolean) => {
    setSourceEnabled(url, enabled)

    return catalogForRenderer()
  })
  handleFromApp('registry:setChannelEnabled', (_event, channel: ReleaseChannel, enabled: boolean) =>
    setChannelEnabled(channel, enabled),
  )
  handleFromApp('registry:assetInfo', (_event, url: string) => readAssetStat(url))
  // A doc published with a release is a release asset like the .b3 is, and a visitor reads it without an
  // account. Neither of these two can reject: both are opened by simply looking at a plugin, and a
  // rejection here is a stack trace in the log on every click that tells nobody anything.
  handleFromApp('registry:releaseDoc', (_event, url: string) => readReleaseDoc(url))
  handleFromApp('registry:freshestVersion', (_event, pluginId: string, sourceUrl?: string) =>
    freshestListedVersion(pluginId, sourceUrl),
  )
  handleFromApp('registry:refreshOffer', () => offerListingRefresh())
  handleFromApp('registry:refreshListing', () => refreshListing())
}

// Ingest side of the user-local registry. local-store owns the files; this is thin glue that returns
// the fresh catalog so the renderer can refresh. Removal (which may also touch printers) is its own
// orchestration, kept out of here on purpose.
// Which managed printers have this plugin installed FROM the sideloaded source, and whether any other
// (bundled/online) source still offers it. The renderer uses this to explain the removal consequences.
// This is the only place that composes local-store with printers + catalog; local-store stays a leaf.
async function localRemoveContext(pluginId: string): Promise<{ printers: { id: string; nick: string }[]; hasOtherSource: boolean }> {
  const localUrl = userLocalSourceUrl()
  const printers = loadPrinters()
    .filter((record) => record.status === 'managed' && record.installedSources?.[pluginId] === localUrl)
    .map((record) => ({ id: record.id, nick: record.nick }))
  const entry = (await loadCatalog()).plugins.find((plugin) => plugin.name === pluginId)
  const hasOtherSource = !!entry && (entry.variants ?? [entry]).some((variant) => variant.registry_url !== localUrl)

  return { printers, hasOtherSource }
}

async function runLocalRemove(win: BrowserWindow, pluginId: string, uninstallFrom: string[]): Promise<void> {
  await Promise.all(uninstallFrom.map((printerId) => runStoreUninstall(win, printerId, pluginId)))
  removeLocalPackage(pluginId)
}

function registerLocalStoreHandlers(getMainWindow: () => BrowserWindow): void {
  // addLocalPackages writes the index synchronously, so a follow-up registry:catalog re-read by the
  // renderer sees the new package. We return only the per-file result (added / errors), not the catalog.
  handleFromApp('localStore:add', (_event, paths: string[]) => addLocalPackages(paths))
  handleFromApp('localStore:doc', (_event, id: string, relativePath: string) => readLocalDoc(id, relativePath))
  handleFromApp('localStore:removeContext', (_event, id: string) => localRemoveContext(id))
  handleFromApp('localStore:remove', (_event, id: string, uninstallFrom: string[]) => runLocalRemove(getMainWindow(), id, uninstallFrom))
}

function registerDevToolsHandlers(): void {
  handleFromApp(
    'devtools:patch:session',
    (_ev, patchId: string, targetId: string, targetName: string, targetContent: string, patchContent: string) =>
      buildSession(patchId, { id: targetId, name: targetName, content: targetContent }, patchContent),
  )

  handleFromApp(
    'devtools:patch:apply',
    (_ev, req: ApplyRequest, targetContent: string, hunksJson: string) => {
      const hunks = JSON.parse(hunksJson)

      return applyPatch(targetContent, req, hunks)
    },
  )
}

function registerSettingsHandlers(): void {
  handleFromApp('settings:get', () => loadSettings())
  handleFromApp('settings:set', (_ev, patch: Partial<AppSettings>) => saveSettings(patch))
}

function registerAppUpdateHandlers(getMainWindow: () => BrowserWindow): void {
  handleFromApp('app-update:installNow', () => installAppUpdate())
  handleFromApp('app-update:openDownload', (_ev, url: string) => openAppDownloadPage(url))
  handleFromApp('app-update:openWebsite', () => openBespok3dWebsite())
  handleFromApp('app-update:checkNow', () => checkForUpdatesNow(getMainWindow))
  handleFromApp('app-update:download', () => downloadAppUpdate())
  handleFromApp('app-update:reconfigure', () => reconfigureUpdates(getMainWindow))
  handleFromApp('app-update:listReleases', () => listAppReleases())
  handleFromApp('app-update:rollback', (_ev, tag: string) => rollbackToRelease(tag))
  handleFromApp('app-update:consumeApplied', () => consumeAppliedUpdate())
}

export function registerIpc(getMainWindow: () => BrowserWindow): void {
  // Teach the daemon transport how to find a printer that moved, so a flip-flopping DHCP lease never
  // fails a daemon call: it re-resolves the live address and retries. Wired once at startup.
  setAddressResolver(resolveLiveAddress)
  // Synchronous because the preload script publishes this on the api object it builds at load, before
  // any renderer code can await anything. Only main knows where this build keeps the packages it
  // ships, so preload cannot read the version itself.
  onFromApp('daemon:expected-version', (event) => { event.returnValue = expectedDaemonVersion() })
  handleFromApp('shell:openUrl', (event, url: unknown) => openOrReportWebLink(url, event.sender))
  handleFromApp('mdns:start', () => startMdnsScan(getMainWindow()))
  handleFromApp('mdns:stop', () => stopMdnsScan())
  registerSettingsHandlers()
  registerAppUpdateHandlers(getMainWindow)
  registerAccessHandlers()
  registerKeyHandlers()
  registerPrinterHandlers(getMainWindow)
  registerAdapterHandlers()
  registerPrinterOperationHandlers(getMainWindow)
  registerGitHostHandlers()
  registerSecretHandlers(getMainWindow)
  registerStoreHandlers(getMainWindow)
  registerRegistryHandlers()
  registerLocalStoreHandlers(getMainWindow)
  registerDevToolsHandlers()
  registerAnalyticsHandlers()
}

// The window's one line to usage reporting. It hands over a class name and nothing else, and main
// decides what that becomes: reportRenderFailure cleans the string and pins the area itself.
//
// Consent is written here rather than through settings:set on purpose: the answer is the one thing
// that decides whether anything is sent at all, so it is written through the analytics code that
// reads it rather than through the general settings door any window can push a value through.
function registerAnalyticsHandlers(): void {
  handleFromApp('analytics:renderFailure', (_ev, errorClass) => reportRenderFailure(errorClass))
  handleFromApp('analytics:consent', () => usageReportingConsent())
  handleFromApp('analytics:setConsent', (_ev, granted: boolean) => setAnalyticsConsent(granted))
}
