// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReleaseChannel, TrustTier } from '../../../data/types'
import { ChannelMark } from './ChannelMark'
import { ChannelPill } from './ChannelPill'
import { LocalBadge } from './LocalBadge'
import { StatusPill, type StatusKind } from './StatusPill'
import { TrustPill } from './TrustPill'
import '../../../design-system/app.css'

export default { title: 'Common / Badges' }

const CHANNELS: ReleaseChannel[] = ['lts', 'stable', 'rc', 'testing', 'experiment']
const STATUSES: StatusKind[] = ['installed', 'update', 'disabled', 'failed', 'local', 'queued']
const TRUST_TIERS: TrustTier[] = ['any', 'community', 'project', 'manufacturer', 'failed']

// Every channel's mark at the three sizes: the only place colour means "channel".
export function ChannelMarks() {
  return (
    <div>
      {CHANNELS.map((channel) => (
        <div key={channel}>
          <ChannelMark channel={channel} size="sm" />
          <ChannelMark channel={channel} />
          <ChannelMark channel={channel} size="lg" />
        </div>
      ))}
    </div>
  )
}

// The pill a card wears: the channel letter, then its name.
export function ChannelPills() {
  return <div>{CHANNELS.map((channel) => <ChannelPill key={channel} channel={channel} />)}</div>
}

// Trust is neutral grey for every tier; only a signature that failed to match wears the warning tone.
export function TrustPills() {
  return <div>{TRUST_TIERS.map((tier) => <TrustPill key={tier} trust={tier} icon />)}</div>
}

// A version built from a .b3 file on this machine.
export function LocalSource() {
  return <LocalBadge />
}

// The status pill in every state a card or panel can show.
export function StatusPills() {
  return (
    <div>
      {STATUSES.map((status) => <StatusPill key={status} status={status} />)}
    </div>
  )
}
