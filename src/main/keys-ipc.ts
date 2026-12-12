// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { handleFromApp } from './app-ipc'
import {
  generateKey,
  listKeys,
  removeKey,
  exportPublicKey,
  exportPrivateKey,
  setDefault,
  setAssignments,
  setKeyIcon,
  setPublishedAt,
  localProfilesWithKey,
  importKeyFromProfile,
} from './keys'
import { listPublishedAccountKeys } from './publisher/published-keys'

export function registerKeyHandlers(): void {
  handleFromApp('keys:list', () => listKeys())
  handleFromApp('keys:generate', (_ev, opts) => generateKey(opts))
  handleFromApp('keys:remove', (_ev, id) => removeKey(id))
  handleFromApp('keys:export', (_ev, id) => exportPublicKey(id))
  handleFromApp('keys:exportPrivate', (_ev, id) => exportPrivateKey(id))
  handleFromApp('keys:setDefault', (_ev, id) => setDefault(id))
  handleFromApp('keys:setAssignments', (_ev, id, assignments) => setAssignments(id, assignments))
  handleFromApp('keys:setIcon', (_ev, id, color, image, size) => setKeyIcon(id, color, image, size))
  handleFromApp('keys:setPublishedAt', (_ev, id: string, date: string | null) => setPublishedAt(id, date))
  handleFromApp('keys:published', () => listPublishedAccountKeys())
  handleFromApp('keys:localProfiles', (_ev, fingerprint: string) => localProfilesWithKey(fingerprint))
  handleFromApp('keys:importLocal', (_ev, fingerprint: string, profile: string, publicKey: string) =>
    importKeyFromProfile(fingerprint, profile, publicKey))
}
