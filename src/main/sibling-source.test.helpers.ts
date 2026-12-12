// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A drift guard compares this app with the source of a sibling repo. Where that repo is not checked
// out the guard has nothing to compare, so it fails and says what to check out: a guard that stood
// down in silence let the app and the sibling drift apart with every gate green.
import { existsSync, readFileSync } from 'fs'

export function siblingSource(sourcePath: string, siblingRepo: string): string {
  if (!existsSync(sourcePath)) throw new Error(`${sourcePath} is missing: check out the ${siblingRepo} repo beside this one, or follow the file if ${siblingRepo} moved it.`)

  return readFileSync(sourcePath, 'utf-8')
}
