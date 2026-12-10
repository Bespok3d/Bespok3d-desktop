// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// When the printer keeps a newer daemon than this app would install, the deploy that would also bring
// the jinni and the daemon's packages up to date does not run. Both are brought up here: the jinni is
// sent only when the offer rule says the printer's build is not the one this app offers, and the
// packages come from the files the kept daemon brought with it.
import { isUpgradeOffered, reportedVersionOrNull, type PackageBuild } from '@bespok3d/contract'
import type { OpenedAdapter } from '../adapters/adapter-package'
import type { AdapterRun, StepProgress } from '../adapters/adapter-run'
import { DAEMON_VENV_REFRESH_STEP_ID, JINNI_DEPLOY_STEP_ID } from '../adapters/step-ids'
import type { SshSession } from '../ssh'
import { printerFileReadCommand } from './printer-file-read'

// The jinni lives beside the daemon and names its version in this file.
const JINNI_VERSION_FILE_IN_ROOT = 'var/lib/daemon/version.json'
const JINNI_VERSION_FIELD = /"jinni_version"\s*:\s*"([^"]+)"/
// The adapter keeps each machinery package's signed manifest here, named after the package.
const MACHINERY_MANIFEST_DIR_IN_ROOT = 'var/lib/daemon/manifests'

interface InstalledJinni {
  version: string | null
  fingerprint: string | null
}

export async function installedJinniVersion(ssh: SshSession, bespok3dRoot: string): Promise<string | null> {
  const versionFile = await ssh.exec(printerFileReadCommand(`${bespok3dRoot}/${JINNI_VERSION_FILE_IN_ROOT}`))

  return reportedVersionOrNull(versionFile.match(JINNI_VERSION_FIELD)?.[1])
}

export async function installedJinniFingerprint(ssh: SshSession, bespok3dRoot: string, jinniPackage: string): Promise<string | null> {
  const manifestPath = `${bespok3dRoot}/${MACHINERY_MANIFEST_DIR_IN_ROOT}/${jinniPackage}.json`
  const manifestText = await ssh.exec(printerFileReadCommand(manifestPath))

  return fingerprintOf(manifestText)
}

// A missing or torn manifest names no fingerprint, and the offer rule then weighs versions alone.
function fingerprintOf(manifestText: string): string | null {
  try {
    const manifest: unknown = JSON.parse(manifestText)
    const fingerprint = (manifest as { fingerprint?: unknown } | null)?.fingerprint

    return typeof fingerprint === 'string' ? fingerprint : null
  } catch {
    return null
  }
}

// This path runs on its own, with no one asked, so it never sends a jinni older than the printer's:
// a newer release is kept, an older one is replaced, and within one release the fingerprints decide,
// so a rebuild of the same version still lands. A printer with no jinni at all is behind.
function jinniIsBehind(installed: InstalledJinni, offered: PackageBuild): boolean {
  if (installed.version === null) return true

  return isUpgradeOffered({ version: installed.version, fingerprint: installed.fingerprint }, offered, 'release')
}

// The jinni rides inside the adapter package, so the build on offer is that package's own.
function jinniOfferedBy(adapter: OpenedAdapter): PackageBuild {
  return { version: adapter.metadata.jinniVersion, fingerprint: adapter.fingerprint }
}

async function installedJinniOn(session: SshSession, adapter: OpenedAdapter): Promise<InstalledJinni> {
  const bespok3dRoot = adapter.metadata.workspaceRoot

  return {
    version: await installedJinniVersion(session, bespok3dRoot),
    fingerprint: await installedJinniFingerprint(session, bespok3dRoot, adapter.metadata.jinniPackage),
  }
}

async function bringJinniUpUnlessCurrent(run: AdapterRun, onProgress: StepProgress): Promise<void> {
  if (!run.hasStep(JINNI_DEPLOY_STEP_ID)) return
  const installed = await run.withAppSession((session) => installedJinniOn(session, run.adapter))
  if (!jinniIsBehind(installed, jinniOfferedBy(run.adapter))) return

  await run.runStep(JINNI_DEPLOY_STEP_ID, onProgress, { sendChangedFilesOnly: true })
}

export async function refreshKeptDaemon(run: AdapterRun, onProgress: StepProgress): Promise<void> {
  await bringJinniUpUnlessCurrent(run, onProgress)
  if (run.hasStep(DAEMON_VENV_REFRESH_STEP_ID)) await run.runStep(DAEMON_VENV_REFRESH_STEP_ID, onProgress)
}
