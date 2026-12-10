// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The daemon package as the adapter client reads it: its manifest and its payload under 'files/'.
// The package is opened only when a step first asks, because most steps never do, and then once per
// job so every read in the job comes from the same proved copy. A failed open is not kept, so a retried
// step tries again.
import type { DaemonPackageSource } from '../adapter-sandbox/sdk-handlers'
import { DAEMON_PACKAGE } from '../daemon-client/version'
import type { BundledPackage } from '../store/bundled-package'
import { PAYLOAD_PREFIX } from '../store/payload-entries'
import { openSystemPackage } from '../store/system-package'

const MANIFEST_PATH = 'manifest.json'

interface OpeningMemo {
  opening?: Promise<BundledPackage>
}

function openDaemonPackage(): Promise<BundledPackage> {
  return openSystemPackage(DAEMON_PACKAGE)
}

function memberBytes(daemonPackage: BundledPackage, packagePath: string): Buffer {
  if (packagePath === MANIFEST_PATH) return daemonPackage.manifestBytes()
  if (!packagePath.startsWith(PAYLOAD_PREFIX)) throw new Error(`The daemon package has no member ${packagePath}`)

  return daemonPackage.payloadBytes(packagePath.slice(PAYLOAD_PREFIX.length))
}

function forgetFailedOpening(memo: OpeningMemo, openError: unknown): never {
  delete memo.opening
  throw openError
}

function openedOnce(memo: OpeningMemo, openPackage: () => Promise<BundledPackage>): Promise<BundledPackage> {
  memo.opening ??= openPackage().catch((openError: unknown) => forgetFailedOpening(memo, openError))

  return memo.opening
}

export function daemonPackageSource(openPackage: () => Promise<BundledPackage> = openDaemonPackage): DaemonPackageSource {
  const memo: OpeningMemo = {}

  return {
    read: async (packagePath) => memberBytes(await openedOnce(memo, openPackage), packagePath),
  }
}
