// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { ChannelsFirstRun } from './ChannelsFirstRun'

export default { title: 'First run / Release channels' }

function noop() {}

// What a fresh install meets: testing and experiment start switched off.
export function FreshInstall() {
  return <ChannelsFirstRun enabledChannels={['lts', 'stable', 'rc']} defaultChannel="stable" onSave={noop} onDismiss={noop} />
}

export function EveryChannelOn() {
  return <ChannelsFirstRun enabledChannels={['lts', 'stable', 'rc', 'testing', 'experiment']} defaultChannel="rc" onSave={noop} onDismiss={noop} />
}
