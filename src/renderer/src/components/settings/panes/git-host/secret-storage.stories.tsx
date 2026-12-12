// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { SecretStorageGroup } from './secret-storage'
import '../../settings.css'

export default { title: 'Settings / Git host / Saved sign-in' }

async function noReload() {}

// The catalog starts on the system keychain; the switch really moves, because the stub keeps the choice.
export function SavedSignIn() {
  return (
    <div className="settings-body">
      <SecretStorageGroup connecting={false} onStorageChanged={noReload} />
    </div>
  )
}
