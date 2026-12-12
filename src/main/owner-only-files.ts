// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { chmodSync, existsSync, mkdirSync, readdirSync } from 'fs'
import { join } from 'path'

// Read and write for the user who owns the file, nothing for anyone else on the machine. Every file
// that holds a secret (a signing key, a printer's token, certificate and access key, a git host token)
// is written with it.
export const OWNER_ONLY_FILE_MODE = 0o600

// The folder that holds those files: only its owner may list it or reach into it, so nobody else on
// the machine even learns which secrets exist.
export const OWNER_ONLY_FOLDER_MODE = 0o700

// mkdirSync applies the mode only to the folders it creates; an older app's folder is fixed at start.
export function ownerOnlyFolder(dir: string): string {
  mkdirSync(dir, { recursive: true, mode: OWNER_ONLY_FOLDER_MODE })

  return dir
}

// writeFileSync and mkdirSync apply a mode only when they create, so a secret an older app wrote stays
// as readable as it was until something sets its mode again. Run once at start, this fixes the folder
// and the files in it.
export function makeSecretFolderOwnerOnly(dir: string): void {
  if (!existsSync(dir)) return
  setModeOrWarn(dir, OWNER_ONLY_FOLDER_MODE)
  filesInOrWarn(dir).forEach((fileName) => setModeOrWarn(join(dir, fileName), OWNER_ONLY_FILE_MODE))
}

// One path the app cannot change or list (owned by another user, deleted meanwhile) must not stop the
// app from opening, so it is named in the log and the rest are still fixed.
function filesInOrWarn(dir: string): string[] {
  try {
    return readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => entry.name)
  } catch (failure) {
    console.warn(`Could not list ${dir} to make its files readable only by their owner: ${String(failure)}`)

    return []
  }
}

function setModeOrWarn(path: string, mode: number): void {
  try {
    chmodSync(path, mode)
  } catch (failure) {
    console.warn(`Could not make ${path} readable only by its owner: ${String(failure)}`)
  }
}
