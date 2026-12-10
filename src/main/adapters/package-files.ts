// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The files of a proved adapter package, as its client reads them through the SDK. Only what the
// proof covered is served: the signed manifest and the members its files list names and hashes.
import type { PackageFileSource } from '../adapter-sandbox/sdk-handlers'

const MANIFEST_PATH = 'manifest.json'

export function provedPackageFiles(manifestBytes: Buffer, listedMembers: ReadonlyMap<string, Buffer>): PackageFileSource {
  const servedFiles = new Map([[MANIFEST_PATH, manifestBytes], ...listedMembers])

  return {
    read: (packagePath) => readServedFile(servedFiles, packagePath),
    list: (packageDirectory) => Promise.resolve(filesUnder([...servedFiles.keys()], packageDirectory)),
  }
}

function readServedFile(servedFiles: ReadonlyMap<string, Buffer>, packagePath: string): Promise<Uint8Array> {
  const fileBytes = servedFiles.get(packagePath)
  if (!fileBytes) return Promise.reject(new Error(`The adapter package has no file ${packagePath}`))

  return Promise.resolve(fileBytes)
}

function filesUnder(packagePaths: readonly string[], packageDirectory: string): string[] {
  const directoryPrefix = directoryPrefixOf(packageDirectory)

  return packagePaths.filter((packagePath) => packagePath.startsWith(directoryPrefix)).sort()
}

// The package root lists every file; any other directory lists only what sits below it, so files/a
// never matches files/ab.
function directoryPrefixOf(packageDirectory: string): string {
  const trimmedDirectory = packageDirectory.replace(/\/+$/, '')

  return trimmedDirectory === '' ? '' : `${trimmedDirectory}/`
}
