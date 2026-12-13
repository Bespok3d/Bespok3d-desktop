// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, vi, beforeEach } from 'vitest'
import AdmZip from 'adm-zip'
import * as openpgp from 'openpgp'
import type { BrowserWindow } from 'electron'
import type { MergedEntry } from '../registry/model'
import type { PrinterRecord } from '../printers'

vi.mock('electron', () => ({ app: { getVersion: () => '0.7.8' } }))
vi.mock('../printers', () => ({ updatePrinter: vi.fn() }))
vi.mock('../analytics', () => ({ reportEvent: vi.fn() }))
vi.mock('../analytics/errors', () => ({ reportErrorEvent: vi.fn() }))
vi.mock('../registry', () => ({ loadCatalog: vi.fn() }))
vi.mock('./catalog-archive', () => ({ findCatalogVariant: vi.fn(), resolveArchiveBytes: vi.fn(), discardCachedArchive: vi.fn() }))
vi.mock('./progress', () => ({ sendAppStep: vi.fn(), sendPhaseStep: vi.fn(), sendUpload: vi.fn() }))
// capsOrFallback is NOT stubbed: it is the degrade under test, so it runs for real over the mocked
// printer reads below. A stub of it would prove only that the stub does not throw.
vi.mock('./record-sync', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./record-sync')>()),
  capsAfterInstall: vi.fn(),
  recordAppliedVars: () => ({}),
}))
vi.mock('../daemon-client/client', () => ({ fetchCapabilities: vi.fn(), installPlugin: vi.fn(), fetchDaemonStatus: vi.fn(), fetchPluginConfig: vi.fn(), fetchFileHashesOrNone: vi.fn(async () => null) }))
vi.mock('../daemon-client/status', () => ({ getManagedRecord: vi.fn(), parseCaps: () => ({ installedIds: [] }), DAEMON_QUERY_TIMEOUT_MS: 8000 }))
vi.mock('../daemon-client/feeds/install-progress', () => ({ watchInstallProgress: vi.fn() }))
// The real readableDaemonFailure calls the real daemonGuardMessage, so the stand-in calls the mocked one.
function readableFromMockedGuard(error: unknown): unknown {
  const message = vi.mocked(daemonGuardMessage)(error)

  return message ? new Error(message) : error
}
vi.mock('../daemon-client/guard', () => ({ daemonGuardMessage: vi.fn(), readableDaemonFailure: readableFromMockedGuard }))
vi.mock('../registry/resolve/latest-release', () => ({ fetchLatestRelease: vi.fn() }))

import { installGuarded } from './install'
import { reportErrorEvent } from '../analytics/errors'
import { reportEvent } from '../analytics'
import { fetchLatestRelease } from '../registry/resolve/latest-release'
import { updatePrinter } from '../printers'
import { sendAppStep } from './progress'
import { loadCatalog } from '../registry'
import { findCatalogVariant, resolveArchiveBytes, discardCachedArchive } from './catalog-archive'
import { capsAfterInstall } from './record-sync'
import { fetchCapabilities, installPlugin, fetchDaemonStatus, fetchPluginConfig, fetchFileHashesOrNone } from '../daemon-client/client'
import { getManagedRecord } from '../daemon-client/status'
import { watchInstallProgress } from '../daemon-client/feeds/install-progress'
import { daemonGuardMessage } from '../daemon-client/guard'
import { PLACEMENT_REFUSED_PREFIX } from './package-refused'
import { dependencyFailedMessage } from './dependency-failed'
import { printerSettingsUnreadMessage } from './settings-unread'
import { DaemonHttpError } from '../daemon-client/transport'
import { malformedPackageMessage } from './malformed-package'

const LISTED_ENTRY: MergedEntry = {
  name: 'idle-timeout',
  version: '0.2.0',
  trust: 'project',
  signer: null,
  registry_url: '/registry/index.json',
  channel: 'stable',
}

function packageWith(manifest: Record<string, unknown>): Buffer {
  const archive = new AdmZip()
  archive.addFile('manifest.json', Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8'))
  archive.addFile('config/main.cfg', Buffer.from('# obviously fake payload\n', 'utf8'))

  return archive.toBuffer()
}

const HONEST_MANIFEST = {
  name: 'idle-timeout',
  version: '0.2.0',
  install: { config: { 'main.cfg': 'config/main.cfg' } },
  files: [{ path: 'config/main.cfg', sha256: 'f'.repeat(64) }],
}

function stubTheHappyPathAround(archiveBytes: Buffer): void {
  vi.mocked(getManagedRecord).mockReturnValue({ id: 'printer-1', ip: '203.0.113.7' } as never)
  vi.mocked(loadCatalog).mockResolvedValue({ plugins: [LISTED_ENTRY] } as never)
  vi.mocked(findCatalogVariant).mockReturnValue(LISTED_ENTRY)
  vi.mocked(resolveArchiveBytes).mockResolvedValue(archiveBytes)
  vi.mocked(fetchCapabilities).mockResolvedValue({} as never)
  vi.mocked(watchInstallProgress).mockResolvedValue(() => undefined)
  vi.mocked(installPlugin).mockResolvedValue({ steps: [] } as never)
  vi.mocked(fetchPluginConfig).mockResolvedValue(null)
  vi.mocked(capsAfterInstall).mockResolvedValue({ installedIds: ['idle-timeout'] } as never)
}

function install(): Promise<unknown> {
  return installGuarded({} as BrowserWindow, 'printer-1', 'idle-timeout')
}

const DEP_ID = 'print-prefs-core'
// A refusal, not a passing failure, so the printer is not asked again before the plugin is refused.
const READ_REFUSED = new DaemonHttpError(409, 'outside the plugin root', 'daemon 409: outside the plugin root')

// A dependency is resolved and uploaded by a code path of its own inside the same install, so the two
// archives have to be told apart: the stub answers per plugin id rather than handing back one buffer.
function stubADependencyResolvingTo(depArchive: Buffer, mainArchive: Buffer): void {
  stubTheHappyPathAround(mainArchive)
  vi.mocked(findCatalogVariant).mockImplementation((_catalog, pluginId) => ({ ...LISTED_ENTRY, name: pluginId }))
  vi.mocked(resolveArchiveBytes).mockImplementation((entry) => Promise.resolve(entry.name === DEP_ID ? depArchive : mainArchive))
}

function installWithDependency(): Promise<unknown> {
  return installGuarded({} as BrowserWindow, 'printer-1', 'idle-timeout', undefined, [DEP_ID])
}

// Signed by a key generated here and thrown away, so it is by construction NOT in the anchor set the
// app ships. Its only job is to be a well-formed signature that must still be refused.
async function signedByAStranger(manifest: Record<string, unknown>): Promise<Buffer> {
  const generated = await openpgp.generateKey({ userIDs: [{ name: 'Stranger', email: 'stranger@example.invalid' }], format: 'object' })
  const manifestBytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  const message = await openpgp.createMessage({ binary: manifestBytes })
  const armored = await openpgp.sign({ message, signingKeys: generated.privateKey, detached: true })
  const archive = new AdmZip()
  archive.addFile('manifest.json', manifestBytes)
  archive.addFile('manifest.json.sig', Buffer.from(armored as string, 'utf8'))
  archive.addFile('config/main.cfg', Buffer.from('# obviously fake payload\n', 'utf8'))

  return archive.toBuffer()
}

// updatePrinter takes either a plain patch or an updater; the install path must use the updater form
// so a status ping that landed mid-install is merged rather than clobbered, and the assertion below
// only means anything once that form is confirmed.
function patchAppliedToRecord(patch: Parameters<typeof updatePrinter>[1], before: Partial<PrinterRecord> = {}): Partial<PrinterRecord> {
  if (typeof patch !== 'function') throw new Error('install must patch the printer record through an updater function')

  return patch(before as PrinterRecord)
}

describe('runStoreInstall package verification', () => {
  beforeEach(() => vi.clearAllMocks())

  // The check sits after resolveArchiveBytes rather than inside it, so it covers all three ways the
  // bytes can arrive. This is the cache-hit case: bytes read straight off local disk, never fetched
  // during this install. A buffer that verified when it was cached proves nothing about the file now.
  it('refuses a cached archive whose manifest names a different plugin, before anything is uploaded', async () => {
    stubTheHappyPathAround(packageWith({ ...HONEST_MANIFEST, name: 'camera' }))
    await expect(install()).rejects.toThrow(/contains plugin "camera"/)
    expect(installPlugin).not.toHaveBeenCalled()
  })

  it('refuses a cached archive downgraded below the listed version, before anything is uploaded', async () => {
    stubTheHappyPathAround(packageWith({ ...HONEST_MANIFEST, version: '0.1.9' }))
    await expect(install()).rejects.toThrow(/older than the listed/)
    expect(installPlugin).not.toHaveBeenCalled()
  })

  // The unsigned cases above would still pass if install.ts checked against a permissive anchor set, so
  // this is the case that pins it to the set the app actually ships: a real, well-formed signature by a
  // key nobody anchored. Refusing it is the only outcome that distinguishes checking from pretending.
  it('refuses a package signed by a key outside the anchor set the app ships', async () => {
    stubTheHappyPathAround(await signedByAStranger(HONEST_MANIFEST))
    await expect(install()).rejects.toThrow(/does not check out against any key this app trusts/)
    expect(installPlugin).not.toHaveBeenCalled()
  })

  it('installs a package that passes and records the tier its signature earned', async () => {
    stubTheHappyPathAround(packageWith(HONEST_MANIFEST))
    await install()
    expect(installPlugin).toHaveBeenCalled()
    const [, recordPatch] = vi.mocked(updatePrinter).mock.calls[0]
    expect(patchAppliedToRecord(recordPatch).installedPackageTrust).toEqual({ 'idle-timeout': 'unknown' })
  })
})

// The lost Spoolman server: an Update from an app that never saved a setting must keep the one the
// printer already runs, while a value the user gave this app still wins.
describe('runStoreInstall with settings the printer already holds', () => {
  beforeEach(() => vi.clearAllMocks())

  it('fills a setting the app does not have from the printer, and keeps the app value over it', async () => {
    stubTheHappyPathAround(packageWith(HONEST_MANIFEST))
    vi.mocked(fetchPluginConfig).mockResolvedValue({ SERVER: 'spoolman.example', PORT: '7912' })
    await installGuarded({} as BrowserWindow, 'printer-1', 'idle-timeout', { PORT: '7999' })
    const [, , , sentVars] = vi.mocked(installPlugin).mock.calls[0]
    expect(sentVars).toEqual({ SERVER: 'spoolman.example', PORT: '7999' })
  })

  // The printer puts a default in place of every setting a plugin arrives without, so sending the app
  // values alone would replace the settings the user saved there.
  it('sends nothing and says why when the printer will not say which settings it keeps', async () => {
    stubTheHappyPathAround(packageWith(HONEST_MANIFEST))
    vi.mocked(fetchPluginConfig).mockRejectedValue(READ_REFUSED)
    await expect(installGuarded({} as BrowserWindow, 'printer-1', 'idle-timeout', { PORT: '7999' })).rejects.toThrow(printerSettingsUnreadMessage('idle-timeout', READ_REFUSED.message))
    expect(installPlugin).not.toHaveBeenCalled()
  })

  it('fills a setting nobody saved with the default the plugin declares', async () => {
    stubTheHappyPathAround(packageWith(HONEST_MANIFEST))
    vi.mocked(findCatalogVariant).mockReturnValue({ ...LISTED_ENTRY, config: [{ key: 'CAMERA_FREEZE_RECOVERY', type: 'toggle', default: true }] } as MergedEntry)
    await installGuarded({} as BrowserWindow, 'printer-1', 'idle-timeout', { PORT: '7999' })
    const [, , , sentVars] = vi.mocked(installPlugin).mock.calls[0]
    expect(sentVars).toEqual({ CAMERA_FREEZE_RECOVERY: 'true', PORT: '7999' })
  })
})

const LISTED_ASSET_URL = 'https://api.github.com/repos/fixture-owner/idle-timeout/releases/assets/1111'
const FRESH_ASSET_URL = 'https://api.github.com/repos/fixture-owner/idle-timeout/releases/assets/2222'
const REPO_ENTRY: MergedEntry = { ...LISTED_ENTRY, download_url: LISTED_ASSET_URL }

function stubTheRepoAnswering(fresh: { version: string; downloadUrl: string } | null): void {
  vi.mocked(findCatalogVariant).mockReturnValue(REPO_ENTRY)
  vi.mocked(fetchLatestRelease).mockResolvedValue(fresh)
}

// The store page shows what the plugin's own repo last released, so the install has to fetch THAT
// release: fetching the one the list named would put an older build on the printer than the number the
// owner clicked. These pin both halves, including that the refusal still judges against the refreshed
// version, which is what stops a raised number from ever shipping stale bytes.
describe('runStoreInstall when the plugin repo has released since its list was published', () => {
  function entrySentToTheDevice(): MergedEntry {
    return vi.mocked(resolveArchiveBytes).mock.calls[0][0]
  }

  beforeEach(() => vi.clearAllMocks())

  it('fetches the release the store showed rather than the one the list named', async () => {
    stubTheHappyPathAround(packageWith({ ...HONEST_MANIFEST, version: '0.3.0' }))
    stubTheRepoAnswering({ version: '0.3.0', downloadUrl: FRESH_ASSET_URL })
    await install()

    expect(entrySentToTheDevice().version).toBe('0.3.0')
    expect(entrySentToTheDevice().download_url).toBe(FRESH_ASSET_URL)
  })

  it('still refuses a package older than the refreshed version', async () => {
    stubTheHappyPathAround(packageWith(HONEST_MANIFEST))
    stubTheRepoAnswering({ version: '0.3.0', downloadUrl: FRESH_ASSET_URL })

    await expect(install()).rejects.toThrow(/older than the listed/)
    expect(installPlugin).not.toHaveBeenCalled()
  })

  it('installs what the list named when the repo will not answer', async () => {
    stubTheHappyPathAround(packageWith(HONEST_MANIFEST))
    stubTheRepoAnswering(null)
    await install()

    expect(entrySentToTheDevice().download_url).toBe(LISTED_ASSET_URL)
    expect(installPlugin).toHaveBeenCalled()
  })
})

// The floors the list printed are the listed build's. The build actually sent says its own.
describe('runStoreInstall weighing the floors of a newer release than the list named', () => {
  beforeEach(() => vi.clearAllMocks())

  it('refuses a newer release whose own manifest raised the daemon floor the list did not print', async () => {
    stubTheHappyPathAround(packageWith({ ...HONEST_MANIFEST, version: '0.3.0', min_daemon_version: '0.12.22' }))
    stubTheRepoAnswering({ version: '0.3.0', downloadUrl: FRESH_ASSET_URL })
    vi.mocked(fetchDaemonStatus).mockResolvedValue({ version: '0.12.19' } as never)

    await expect(install()).rejects.toThrow('Update the daemon on this printer')
    expect(installPlugin).not.toHaveBeenCalled()
  })

  it('installs a newer release that dropped the daemon floor the list printed for the listed build', async () => {
    stubTheHappyPathAround(packageWith({ ...HONEST_MANIFEST, version: '0.3.0' }))
    vi.mocked(findCatalogVariant).mockReturnValue({ ...REPO_ENTRY, min_daemon_version: '0.12.22' })
    vi.mocked(fetchLatestRelease).mockResolvedValue({ version: '0.3.0', downloadUrl: FRESH_ASSET_URL })
    vi.mocked(fetchDaemonStatus).mockResolvedValue({ version: '0.12.19' } as never)
    await install()

    expect(installPlugin).toHaveBeenCalled()
  })

  it('refuses a newer release whose own manifest needs a newer app than this one', async () => {
    stubTheHappyPathAround(packageWith({ ...HONEST_MANIFEST, version: '0.3.0', min_app_version: '99.0.0' }))
    stubTheRepoAnswering({ version: '0.3.0', downloadUrl: FRESH_ASSET_URL })

    await expect(install()).rejects.toThrow('needs the Bespok3d app at 99.0.0 or newer')
    expect(installPlugin).not.toHaveBeenCalled()
  })
})

// The printer refuses a package whose manifest does not declare everything inside it. When those bytes
// came from the download cache, the refusal is about that copy and not about the plugin: the cache is
// keyed by name and version, so a package rebuilt and re-released at the same version is handed back
// from the cache for good and the user can never reach the fixed release.
function refuseTheFirstUploadAsMalformed(): void {
  const refusal = new Error('daemon 409')
  vi.mocked(daemonGuardMessage).mockImplementation((failure) =>
    failure === refusal ? malformedPackageMessage('undeclared_member', ['files/site-packages/__pycache__/apprise.pyc']) : null,
  )
  vi.mocked(installPlugin).mockRejectedValueOnce(refusal).mockResolvedValue({ steps: [] } as never)
}

describe('a package the printer refuses as malformed', () => {
  beforeEach(() => vi.clearAllMocks())

  it('installs the freshly downloaded package after throwing away the cached copy the printer refused', async () => {
    stubTheHappyPathAround(packageWith(HONEST_MANIFEST))
    vi.mocked(discardCachedArchive).mockReturnValue(true)
    refuseTheFirstUploadAsMalformed()
    await install()
    expect(vi.mocked(discardCachedArchive).mock.calls.map(([entry]) => entry.name)).toEqual(['idle-timeout'])
    // Each send reads the package twice: once for the floors it declares, once for the upload.
    expect(vi.mocked(resolveArchiveBytes).mock.calls).toHaveLength(4)
    expect(vi.mocked(installPlugin).mock.calls).toHaveLength(2)
  })

  it('tells the user when there was no cached copy to blame, instead of uploading the same bytes twice', async () => {
    stubTheHappyPathAround(packageWith(HONEST_MANIFEST))
    vi.mocked(discardCachedArchive).mockReturnValue(false)
    refuseTheFirstUploadAsMalformed()
    await expect(install()).rejects.toThrow(/MALFORMED_PACKAGE/)
    expect(vi.mocked(installPlugin).mock.calls).toHaveLength(1)
  })

  it('does not send a fresh copy whose own manifest needs a daemon newer than the printer runs', async () => {
    stubTheHappyPathAround(packageWith(HONEST_MANIFEST))
    vi.mocked(resolveArchiveBytes)
      .mockResolvedValueOnce(packageWith(HONEST_MANIFEST))
      .mockResolvedValueOnce(packageWith(HONEST_MANIFEST))
      .mockResolvedValue(packageWith({ ...HONEST_MANIFEST, min_daemon_version: '0.12.22' }))
    vi.mocked(fetchDaemonStatus).mockResolvedValue({ version: '0.12.19' } as never)
    vi.mocked(discardCachedArchive).mockReturnValue(true)
    refuseTheFirstUploadAsMalformed()
    await expect(install()).rejects.toThrow(/0\.12\.22/)
    expect(vi.mocked(installPlugin).mock.calls).toHaveLength(1)
  })
})

// A dependency is uploaded by its own call, before the plugin the user actually picked, so it is a
// third way bytes reach the printer. Without these it verified nothing: deleting the check on the dep
// path left the whole suite green.
describe('dependency package verification', () => {
  beforeEach(() => vi.clearAllMocks())

  it('refuses a dependency whose manifest names a different plugin, before either package is uploaded', async () => {
    stubADependencyResolvingTo(packageWith({ ...HONEST_MANIFEST, name: 'camera' }), packageWith(HONEST_MANIFEST))
    await expect(installWithDependency()).rejects.toThrow(/contains plugin "camera"/)
    expect(installPlugin).not.toHaveBeenCalled()
  })

  it('installs a dependency that verifies, ahead of the plugin that needs it', async () => {
    stubADependencyResolvingTo(packageWith({ ...HONEST_MANIFEST, name: DEP_ID }), packageWith(HONEST_MANIFEST))
    await installWithDependency()
    expect(vi.mocked(installPlugin).mock.calls.map((call) => call[2])).toEqual([DEP_ID, 'idle-timeout'])
  })

  it('announces each step by its key, with the dependency it is installing', async () => {
    stubADependencyResolvingTo(packageWith({ ...HONEST_MANIFEST, name: DEP_ID }), packageWith(HONEST_MANIFEST))
    await installWithDependency()
    expect(vi.mocked(sendAppStep).mock.calls.map((call) => call.slice(3))).toEqual([
      ['installing_dependency', { dependency: DEP_ID }],
      ['sending'],
      ['updating_list'],
    ])
  })

  // A dependency sent with no settings was refused for a missing value, and a retry sent it bare again.
  it('sends a dependency the settings the printer holds for it', async () => {
    stubADependencyResolvingTo(packageWith({ ...HONEST_MANIFEST, name: DEP_ID }), packageWith(HONEST_MANIFEST))
    vi.mocked(fetchPluginConfig).mockImplementation((_record, pluginId) => Promise.resolve(pluginId === DEP_ID ? { PREFS_PATH: '/userdata/prefs' } : null))
    await installWithDependency()
    const [, , dependencyId, dependencyVars] = vi.mocked(installPlugin).mock.calls[0]
    expect([dependencyId, dependencyVars]).toEqual([DEP_ID, { PREFS_PATH: '/userdata/prefs' }])
  })
})

describe('an install whose printer will not say the settings it keeps', () => {
  beforeEach(() => vi.clearAllMocks())

  // Read after the dependency had gone on, a printer that would not say the plugin's settings left the
  // owner a dependency he never chose, for a plugin that never arrived.
  it('puts nothing on the printer when it will not say the settings it keeps for the plugin', async () => {
    stubADependencyResolvingTo(packageWith({ ...HONEST_MANIFEST, name: DEP_ID }), packageWith(HONEST_MANIFEST))
    vi.mocked(fetchPluginConfig).mockImplementation((_record, pluginId) => (pluginId === DEP_ID ? Promise.resolve(null) : Promise.reject(READ_REFUSED)))
    await expect(installWithDependency()).rejects.toThrow(printerSettingsUnreadMessage('idle-timeout', READ_REFUSED.message))
    expect(installPlugin).not.toHaveBeenCalled()
    expect(Object.keys(failedLogsWritten())).toEqual(['idle-timeout'])
  })

  it('refuses the plugin the user picked, not a dependency, when the printer answers no settings read', async () => {
    stubADependencyResolvingTo(packageWith({ ...HONEST_MANIFEST, name: DEP_ID }), packageWith(HONEST_MANIFEST))
    vi.mocked(fetchPluginConfig).mockRejectedValue(READ_REFUSED)
    await expect(installWithDependency()).rejects.toThrow(printerSettingsUnreadMessage('idle-timeout', READ_REFUSED.message))
    expect(installPlugin).not.toHaveBeenCalled()
    expect(Object.keys(failedLogsWritten())).toEqual(['idle-timeout'])
  })

  it('puts nothing on the printer when it will not say the settings it keeps for a dependency', async () => {
    stubADependencyResolvingTo(packageWith({ ...HONEST_MANIFEST, name: DEP_ID }), packageWith(HONEST_MANIFEST))
    vi.mocked(fetchPluginConfig).mockImplementation((_record, pluginId) => (pluginId === DEP_ID ? Promise.reject(READ_REFUSED) : Promise.resolve(null)))
    await expect(installWithDependency()).rejects.toThrow(printerSettingsUnreadMessage(DEP_ID, READ_REFUSED.message))
    expect(installPlugin).not.toHaveBeenCalled()
    expect(Object.keys(failedLogsWritten())).toEqual([DEP_ID, 'idle-timeout'])
  })
})

// What a package carries under files/ is unpacked into a directory named for its own plugin, so two
// plugins shipping a folder of the same name are not writing over each other's copy of anything.
function packageDeploying(manifest: Record<string, unknown>, deployedPaths: readonly string[]): Buffer {
  const archive = new AdmZip()
  archive.addFile('manifest.json', Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8'))
  deployedPaths.forEach((deployedPath) => archive.addFile(`files/${deployedPath}`, Buffer.from('# obviously fake payload\n', 'utf8')))

  return archive.toBuffer()
}

describe('a plugin and its dependency carrying a folder of the same name', () => {
  beforeEach(() => vi.clearAllMocks())

  // Every base-layer plugin ships its patches under patches/, so reading a shared folder name as a
  // clash refused the whole family: rfid-ntag could not be installed beside the plugins it now needs.
  it('installs both, because each package is unpacked into a directory of its own', async () => {
    stubADependencyResolvingTo(
      packageDeploying({ ...HONEST_MANIFEST, name: DEP_ID }, ['patches/fm175xx_reader-v1.4.patch']),
      packageDeploying(HONEST_MANIFEST, ['patches/print_task_config-v1.6.patch']),
    )
    await installWithDependency()
    expect(vi.mocked(installPlugin).mock.calls.map((call) => call[2])).toEqual([DEP_ID, 'idle-timeout'])
  })
})

// A plugin that did not install leaves its attempt on the printer record whether the user installed it
// on its own or inside a batch, and its downloaded package is thrown away so retrying fetches the file
// again rather than being handed back the copy that was just refused.
function failedLogsWritten(): Record<string, { phases: { items: { output?: string }[] }[] }> {
  const patches = vi.mocked(updatePrinter).mock.calls.map(([, patch]) => patchAppliedToRecord(patch))

  return Object.assign({}, ...patches.map((patch) => patch.failedInstallLogs ?? {}))
}

const FAILED_BEFORE = { pluginId: 'earlier', timestamp: 1, ok: false, phases: [] }

describe('what a single install leaves behind when the plugin did not install', () => {
  beforeEach(() => vi.clearAllMocks())

  it('keeps why the plugin did not install', async () => {
    stubTheHappyPathAround(packageWith({ ...HONEST_MANIFEST, name: 'camera' }))
    await expect(install()).rejects.toThrow()
    expect(failedLogsWritten()['idle-timeout'].phases[0].items[0].output).toMatch(/contains plugin "camera"/)
  })

  it('throws away the downloaded copy of the package it refused', async () => {
    stubTheHappyPathAround(packageWith({ ...HONEST_MANIFEST, name: 'camera' }))
    await expect(install()).rejects.toThrow()
    expect(vi.mocked(discardCachedArchive).mock.calls.map(([entry]) => entry.name)).toEqual(['idle-timeout'])
  })

  // Installing this plugin answers for this plugin only. Camera is on the printer too and its own
  // refused update is still unexplained, so installing something else cannot be what clears it.
  it('forgets an earlier failure of the plugin that just installed, and no one else', async () => {
    stubTheHappyPathAround(packageWith(HONEST_MANIFEST))
    vi.mocked(capsAfterInstall).mockResolvedValue({ installedIds: ['idle-timeout', 'camera'] } as never)
    const earlier = { 'idle-timeout': FAILED_BEFORE, camera: FAILED_BEFORE }
    await install()
    const [, recordPatch] = vi.mocked(updatePrinter).mock.calls[0]
    expect(Object.keys(patchAppliedToRecord(recordPatch, { failedInstallLogs: earlier }).failedInstallLogs ?? {})).toEqual(['camera'])
  })
})

describe('what an install leaves behind when a dependency did not install', () => {
  beforeEach(() => vi.clearAllMocks())

  it('keeps why a dependency did not install, under the dependency, not the plugin waiting on it', async () => {
    stubADependencyResolvingTo(packageWith({ ...HONEST_MANIFEST, name: 'camera' }), packageWith(HONEST_MANIFEST))
    await expect(installWithDependency()).rejects.toThrow()
    expect(Object.keys(failedLogsWritten())).toEqual([DEP_ID, 'idle-timeout'])
    // The dependency was refused; the plugin waiting on it simply never got its turn, and each is
    // filed with its own reason, the same two sentences a batch writes for the same pair.
    expect(failedLogsWritten()[DEP_ID].phases[0].items[0].output).toMatch(/contains plugin "camera"/)
    expect(failedLogsWritten()['idle-timeout'].phases[0].items[0].output).toMatch(/which it needs, was not installed either/)
  })

  it('names a dependency the printer refused in the printer\'s own sentence, not its raw answer', async () => {
    const refusal = `${PLACEMENT_REFUSED_PREFIX}${DEP_ID} does more on the printer than it asks permission for.`
    stubADependencyResolvingTo(packageWith({ ...HONEST_MANIFEST, name: DEP_ID }), packageWith(HONEST_MANIFEST))
    const daemonAnswer = new Error('daemon 409: {"detail":{"error":"placement"}}')
    vi.mocked(installPlugin).mockRejectedValue(daemonAnswer)
    vi.mocked(daemonGuardMessage).mockImplementation((error) => (error === daemonAnswer ? refusal : null))
    await expect(installWithDependency()).rejects.toThrow(dependencyFailedMessage(DEP_ID, refusal))
    expect(failedLogsWritten()[DEP_ID].phases[0].items[0].output).toBe(`${DEP_ID} does more on the printer than it asks permission for.`)
  })

  it('keeps a dependency with no readable manifest under the dependency, not the plugin waiting on it', async () => {
    stubADependencyResolvingTo(Buffer.from('not a package'), packageWith(HONEST_MANIFEST))
    await expect(installWithDependency()).rejects.toThrow(new RegExp(DEP_ID))
    expect(Object.keys(failedLogsWritten())).toEqual([DEP_ID, 'idle-timeout'])
    expect(vi.mocked(installPlugin)).not.toHaveBeenCalled()
  })

  it('names a dependency that could not be downloaded, and keeps that failure under the dependency', async () => {
    const mainArchive = packageWith(HONEST_MANIFEST)
    stubADependencyResolvingTo(packageWith({ ...HONEST_MANIFEST, name: DEP_ID }), mainArchive)
    vi.mocked(resolveArchiveBytes).mockImplementation((entry) => (entry.name === DEP_ID ? Promise.reject(new Error('connect ETIMEDOUT')) : Promise.resolve(mainArchive)))
    await expect(installWithDependency()).rejects.toThrow(dependencyFailedMessage(DEP_ID, 'connect ETIMEDOUT'))
    expect(failedLogsWritten()[DEP_ID].phases[0].items[0].output).toBe('connect ETIMEDOUT')
    expect(failedLogsWritten()['idle-timeout'].phases[0].items[0].output).toMatch(/which it needs, was not installed either/)
    expect(vi.mocked(installPlugin)).not.toHaveBeenCalled()
  })
})

// Before a single byte is sent, the install reads the printer to work out which dependencies are
// already there. A printer whose jinni is mid-restart answers that read with a 500, and that used to
// abort an install that had not started yet and file the plugin as one that failed to install.
describe('a printer that will not say what it already has', () => {
  beforeEach(() => vi.clearAllMocks())

  it('gets the plugin installed anyway, dependency and all', async () => {
    stubADependencyResolvingTo(packageWith({ ...HONEST_MANIFEST, name: DEP_ID }), packageWith(HONEST_MANIFEST))
    vi.mocked(fetchCapabilities).mockRejectedValue(new Error('daemon 500: Internal Server Error'))
    await installWithDependency()
    expect(vi.mocked(installPlugin).mock.calls.map((call) => call[2])).toEqual([DEP_ID, 'idle-timeout'])
    expect(failedLogsWritten()).toEqual({})
  })

  it('is never asked by a plugin that needs nothing else installed first', async () => {
    stubTheHappyPathAround(packageWith(HONEST_MANIFEST))
    await install()
    expect(fetchCapabilities).not.toHaveBeenCalled()
  })
})

describe('what a single install counts', () => {
  beforeEach(() => vi.clearAllMocks())

  it('counts one install for the plugin the user chose, not one per package that went up', async () => {
    stubADependencyResolvingTo(packageWith({ ...HONEST_MANIFEST, name: DEP_ID }), packageWith(HONEST_MANIFEST))
    await installWithDependency()

    expect(vi.mocked(reportEvent)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(reportEvent)).toHaveBeenCalledWith('plugin_installed', {})
  })

  it('counts nothing when the install threw, because a plugin that did not land is not installed', async () => {
    stubTheHappyPathAround(packageWith({ ...HONEST_MANIFEST, name: 'some-other-plugin' }))
    await install().catch(() => undefined)

    expect(vi.mocked(reportEvent)).not.toHaveBeenCalled()
  })

  it('says an install failed, and what kind of failure it was', async () => {
    stubTheHappyPathAround(packageWith({ ...HONEST_MANIFEST, name: 'some-other-plugin' }))
    await install().catch(() => undefined)

    expect(vi.mocked(reportErrorEvent)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(reportErrorEvent).mock.calls[0][1]).toBe('plugin-install')
  })

  // The plugin that waited on a dependency did not fail for a reason of its own: the kind reported is
  // the dependency's, so a printer that refused it reads as that refusal and not as a waiting error.
  it('says what kind of failure stopped a dependency, not that the plugin waited on it', async () => {
    stubADependencyResolvingTo(packageWith({ ...HONEST_MANIFEST, name: DEP_ID }), packageWith(HONEST_MANIFEST))
    const daemonAnswer = new Error('daemon 409: {"detail":{"error":"placement"}}')
    vi.mocked(daemonGuardMessage).mockImplementation((error) => (error === daemonAnswer ? `${PLACEMENT_REFUSED_PREFIX}no room for it` : null))
    vi.mocked(installPlugin).mockRejectedValue(daemonAnswer)
    await installWithDependency().catch(() => undefined)

    expect(vi.mocked(reportErrorEvent)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(reportErrorEvent).mock.calls[0][0]).toBe(daemonAnswer)
  })

  it('says nothing about failures when the plugin installed', async () => {
    stubTheHappyPathAround(packageWith(HONEST_MANIFEST))
    await install()

    expect(vi.mocked(reportErrorEvent)).not.toHaveBeenCalled()
  })
})

// The floor used to be checked in the store card's button and nowhere else, so every install that does
// not come from a click on that card walked past it: a recovery after a firmware update, a bundled
// first install, a sideloaded .b3, and a dependency the owner never chose. These call installGuarded
// directly, which is exactly what those paths do, and no card is involved anywhere in them.
function stubEntryDemanding(floor: string, reportedDaemon: string): void {
  stubTheHappyPathAround(packageWith({ ...HONEST_MANIFEST, min_daemon_version: floor }))
  vi.mocked(fetchDaemonStatus).mockResolvedValue({ version: reportedDaemon } as never)
}

const DAEMON_MANIFEST = {
  name: 'bespok3d-daemon',
  version: '0.12.23',
  install: { config: { 'main.cfg': 'config/main.cfg' } },
  files: [{ path: 'config/main.cfg', sha256: 'f'.repeat(64) }],
}

// The daemon's own store card sends its Update through this path, so the daemon arrives here as an
// ordinary package and is weighed like one. What makes it different is the direction of the question:
// the daemon is the package that declares which support package it will drive.
function stubADaemonDemandingSupportPackage(jinniFloor: string, reportedJinni: string): void {
  stubTheHappyPathAround(packageWith({ ...DAEMON_MANIFEST, min_jinni_version: jinniFloor }))
  vi.mocked(findCatalogVariant).mockReturnValue({ ...LISTED_ENTRY, name: 'bespok3d-daemon', version: '0.12.23' })
  vi.mocked(fetchDaemonStatus).mockResolvedValue({ version: '0.12.19' } as never)
  vi.mocked(fetchCapabilities).mockResolvedValue({ jinni_version: reportedJinni } as never)
  vi.mocked(capsAfterInstall).mockResolvedValue({ installedIds: ['bespok3d-daemon'] } as never)
}

function installTheDaemon(): Promise<unknown> {
  return installGuarded({} as BrowserWindow, 'printer-1', 'bespok3d-daemon')
}

describe('the compatibility floor on the install path itself', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('refuses a package the daemon on this printer is too old for, with no card in sight', async () => {
    stubEntryDemanding('0.12.22', '0.12.19')

    await expect(install()).rejects.toThrow(/0\.12\.22/)
    expect(vi.mocked(installPlugin)).not.toHaveBeenCalled()
  })

  it('names the side to update and the version to reach it', async () => {
    stubEntryDemanding('0.12.22', '0.12.19')
    const refusal = await install().catch((error: Error) => error.message)

    expect(refusal).toContain('idle-timeout')
    expect(refusal).toContain('0.12.22')
    expect(refusal).toContain('0.12.19')
    expect(refusal).toContain('Update the daemon on this printer')
  })

  it('refuses a dependency the owner never chose and never saw a card for', async () => {
    stubADependencyResolvingTo(packageWith({ ...HONEST_MANIFEST, name: DEP_ID, min_daemon_version: '0.12.22' }), packageWith(HONEST_MANIFEST))
    vi.mocked(fetchDaemonStatus).mockResolvedValue({ version: '0.12.19' } as never)

    await expect(installWithDependency()).rejects.toThrow(/0\.12\.22/)
    expect(vi.mocked(installPlugin)).not.toHaveBeenCalled()
  })

  // The plugin is the one refused, and its dependency is fine on its own. Installing the dependency
  // anyway leaves the owner things he never chose, for a plugin he did not get.
  it('leaves nothing behind when the plugin is refused but its dependency would have installed', async () => {
    stubADependencyResolvingTo(packageWith({ ...HONEST_MANIFEST, name: DEP_ID }), packageWith({ ...HONEST_MANIFEST, min_daemon_version: '0.12.22' }))
    vi.mocked(fetchDaemonStatus).mockResolvedValue({ version: '0.12.19' } as never)

    await expect(installWithDependency()).rejects.toThrow(/0\.12\.22/)
    expect(vi.mocked(installPlugin)).not.toHaveBeenCalled()
  })

})

const SECOND_DEP_ID = 'print-prefs-extras'

function installWithTwoDependencies(): Promise<unknown> {
  return installGuarded({} as BrowserWindow, 'printer-1', 'idle-timeout', undefined, [DEP_ID, SECOND_DEP_ID])
}

// The dependencies used to be looked up one at a time while installing, so a dependency missing or too
// new halfway down the list was found only after the ones ahead of it were already on the printer: the
// owner kept things he never chose, for a plugin that never arrived (main-index#6).
describe('every dependency is checked before the first one installs', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('installs nothing when a later dependency is missing from every plugin list', async () => {
    stubADependencyResolvingTo(packageWith({ ...HONEST_MANIFEST, name: DEP_ID }), packageWith(HONEST_MANIFEST))
    vi.mocked(findCatalogVariant).mockImplementation((_catalog, pluginId) => {
      if (pluginId === SECOND_DEP_ID) throw new Error(`${pluginId} is not in any plugin list`)

      return { ...LISTED_ENTRY, name: pluginId }
    })

    await expect(installWithTwoDependencies()).rejects.toThrow(`${SECOND_DEP_ID} is not in any plugin list`)
    expect(vi.mocked(installPlugin)).not.toHaveBeenCalled()
  })

  it('installs nothing when a later dependency is too new for the daemon on this printer', async () => {
    stubADependencyResolvingTo(packageWith({ ...HONEST_MANIFEST, name: DEP_ID }), packageWith(HONEST_MANIFEST))
    const secondDepArchive = packageWith({ ...HONEST_MANIFEST, name: SECOND_DEP_ID, min_daemon_version: '0.12.22' })
    const firstDepArchive = packageWith({ ...HONEST_MANIFEST, name: DEP_ID })
    vi.mocked(resolveArchiveBytes).mockImplementation((entry) => Promise.resolve(entry.name === SECOND_DEP_ID ? secondDepArchive : firstDepArchive))
    vi.mocked(fetchDaemonStatus).mockResolvedValue({ version: '0.12.19' } as never)

    await expect(installWithTwoDependencies()).rejects.toThrow('Update the daemon on this printer')
    expect(vi.mocked(installPlugin)).not.toHaveBeenCalled()
  })
})

// The pair only used to be asked in one direction: is this printer's daemon new enough for the
// package? Nothing asked the reverse, so the daemon's own Update button could hand a printer a daemon
// that then refuses to be driven by the support package already on it, leaving the printer enrolled
// and unmanageable with no way back through the app.
describe('the support-package floor a daemon declares', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('refuses a daemon the support package on this printer is too old to be driven by', async () => {
    stubADaemonDemandingSupportPackage('0.1.10', '0.1.9')
    const refusal = await installTheDaemon().catch((error: Error) => error.message)

    expect(refusal).toContain('0.1.10')
    expect(refusal).toContain('0.1.9')
    expect(refusal).toContain('Update the printer support package')
    expect(vi.mocked(installPlugin)).not.toHaveBeenCalled()
  })
})

describe('the compatibility floor lets everything else through', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('installs when the printer reports a daemon at the floor', async () => {
    stubEntryDemanding('0.12.22', '0.12.23')
    await install()

    expect(vi.mocked(installPlugin)).toHaveBeenCalledTimes(1)
  })

  it('installs when the printer will not say what daemon it is running', async () => {
    stubTheHappyPathAround(packageWith({ ...HONEST_MANIFEST, min_daemon_version: '0.12.22' }))
    vi.mocked(fetchDaemonStatus).mockRejectedValue(new Error('daemon restarting'))
    await install()

    expect(vi.mocked(installPlugin)).toHaveBeenCalledTimes(1)
  })

  it('installs a daemon when the support package on this printer meets its floor', async () => {
    stubADaemonDemandingSupportPackage('0.1.10', '0.1.11')
    await installTheDaemon()

    expect(vi.mocked(installPlugin)).toHaveBeenCalledTimes(1)
  })
})

function memberNamesOf(archiveBytes: Buffer): string[] {
  return new AdmZip(archiveBytes).getEntries().map((member) => member.entryName).sort()
}

// Lucio's order (2026-11-10): an install sends only the files the printer does not already hold as signed.
describe('an install over files the printer already holds', () => {
  beforeEach(() => vi.clearAllMocks())

  it('leaves out a file whose printer copy hashes to the signed one', async () => {
    stubTheHappyPathAround(packageWith(HONEST_MANIFEST))
    vi.mocked(fetchFileHashesOrNone).mockResolvedValueOnce({ 'config/main.cfg': 'f'.repeat(64) })
    await install()
    const [, sentArchive] = vi.mocked(installPlugin).mock.calls[0]
    expect(memberNamesOf(sentArchive)).toEqual(['manifest.json'])
  })

  it('sends a file whose printer copy changed', async () => {
    stubTheHappyPathAround(packageWith(HONEST_MANIFEST))
    vi.mocked(fetchFileHashesOrNone).mockResolvedValueOnce({ 'config/main.cfg': 'e'.repeat(64) })
    await install()
    const [, sentArchive] = vi.mocked(installPlugin).mock.calls[0]
    expect(memberNamesOf(sentArchive)).toEqual(['config/main.cfg', 'manifest.json'])
  })
})

// The printer refused a plugin whose service needs a kind of user it has none for, but only after the
// package had been downloaded and sent. The list names those kinds, so the install stops first.
describe('the kinds of user a plugin runs as, on the install path', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    stubTheHappyPathAround(packageWith(HONEST_MANIFEST))
    vi.mocked(findCatalogVariant).mockReturnValue({ ...LISTED_ENTRY, runas_classes: ['guest'] })
    vi.mocked(fetchDaemonStatus).mockResolvedValue({ version: '0.16.0' } as never)
  })

  it('refuses a plugin this printer has no user for, before the package is downloaded', async () => {
    vi.mocked(fetchCapabilities).mockResolvedValue({ capability_flags: ['runas:klipper'] } as never)

    await expect(install()).rejects.toThrow(/idle-timeout.*\(guest\)/)
    expect(resolveArchiveBytes).not.toHaveBeenCalled()
    expect(installPlugin).not.toHaveBeenCalled()
  })

  it('weighs the kinds of user the downloaded build declares when the list names none', async () => {
    const service = [{ name: 'feeder', runas: 'guest' }]
    stubTheHappyPathAround(packageWith({ ...HONEST_MANIFEST, install: { ...HONEST_MANIFEST.install, service } }))
    vi.mocked(findCatalogVariant).mockReturnValue(LISTED_ENTRY)
    vi.mocked(fetchCapabilities).mockResolvedValue({ capability_flags: ['runas:klipper'] } as never)

    await expect(install()).rejects.toThrow(/idle-timeout.*\(guest\)/)
    expect(installPlugin).not.toHaveBeenCalled()
  })

  it('installs a plugin this printer has a user for', async () => {
    vi.mocked(fetchCapabilities).mockResolvedValue({ capability_flags: ['runas:guest'] } as never)

    await install()
    expect(installPlugin).toHaveBeenCalled()
  })
})
