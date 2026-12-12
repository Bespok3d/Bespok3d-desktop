// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { chmodSync, existsSync, readdirSync } from 'fs'
import { join } from 'path'

// Read and write for the user who owns the file, nothing for anyone else on the machine. Every file
// that holds a secret (a signing key, a printer's token, certificate and access key, a git host token)
// is written with it.
export const OWNER_ONLY_FILE_MODE = 0o600

// writeFileSync applies a mode only when it creates the file, so a secret an older app wrote stays as
// readable as it was until something sets its mode again. Run once at start, this fixes those files.
export function makeFilesOwnerOnly(dir: string): void {
  if (!existsSync(dir)) return
  readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .forEach((entry) => makeFileOwnerOnly(join(dir, entry.name)))
}

// One file the app cannot change (owned by another user, deleted meanwhile) must not stop the app
// from opening, so it is named in the log and the rest are still fixed.
function makeFileOwnerOnly(path: string): void {
  try {
    chmodSync(path, OWNER_ONLY_FILE_MODE)
  } catch (failure) {
    console.warn(`Could not make ${path} readable only by its owner: ${String(failure)}`)
  }
}
