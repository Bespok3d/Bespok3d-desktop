// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { makePlugin, makeSource } from '../../../../test/fixtures'
import { ChannelFollow } from './ChannelFollow'
import { ChannelChips } from './ChannelChips'
import { InstallPick } from './InstallPick'
import { OnPrinterRow } from './OnPrinterRow'
import { VersionsSection } from './VersionsSection'
import { VersionsTab } from './VersionsTab'
import { sortNewestFirst } from './rows'
import '../../plugin-store.css'

export default { title: 'Store / Plugin panel / Versions' }

function noop(): void {}

const STABLE = makeSource({ version: '1.4.0', channel: 'stable' })
const OLD_STABLE = makeSource({ version: '1.3.2', channel: 'stable', registryUrl: 'github:Bespok3d/main-index/index.json?ref=lts', label: 'Bespok3d Official LTS' })
const TESTING = makeSource({ version: '1.5.0-beta.2', channel: 'testing', registryUrl: 'github:Bespok3d/main-index/index.json?ref=dev', label: 'Bespok3d Official prerelease' })
const EXPERIMENT = makeSource({ version: '1.6.0-exp.1', channel: 'experiment', registryUrl: 'github:someone/index/index.json', label: 'Community list', trust: 'community' })
const SIDELOADED = makeSource({ version: '1.6.0-dev.4', channel: 'experiment', local: true, trust: 'any', registryUrl: 'local' })

const PLUGIN = makePlugin({ id: 'camera', title: 'Camera', sources: [STABLE, OLD_STABLE, TESTING, EXPERIMENT, SIDELOADED] })
const INSTALLED_STABLE = { installedSource: STABLE.registryUrl, installedChannel: 'stable' as const, installedVersion: '1.4.0' }

export function SwitchedOffChannelsHidden() {
  return (
    <VersionsTab
      plugin={PLUGIN} installed={INSTALLED_STABLE} selectedKey={`${STABLE.registryUrl}::stable`} ceiling="stable"
      primaryChannel="stable" disabledChannels={['testing', 'experiment']}
      onSelect={noop} onSelectVariant={noop} onChannelPref={noop} onResetChannelPref={noop} onRemoveLocal={noop}
    />
  )
}

export function EveryChannelOnWithOverride() {
  return (
    <VersionsTab
      plugin={PLUGIN} installed={INSTALLED_STABLE} selectedKey={`${TESTING.registryUrl}::testing`} ceiling="testing"
      primaryChannel="stable" disabledChannels={[]} channelOverride="testing"
      onSelect={noop} onSelectVariant={noop} onChannelPref={noop} onResetChannelPref={noop} onRemoveLocal={noop}
    />
  )
}

export function UpdateConfirmList() {
  return (
    <VersionsSection
      sources={sortNewestFirst(PLUGIN.sources)} allSources={PLUGIN.sources} selectedKey={`${TESTING.registryUrl}::testing`}
      installed={{ installedSource: STABLE.registryUrl, installedVersion: '1.2.0' }} onSelect={noop}
    />
  )
}

export function FollowPicker() {
  return (
    <div className="panel-versions">
      <ChannelFollow ceiling="stable" disabledChannels={['experiment']} overridden={false} onFollow={noop} onReset={noop} />
      <ChannelFollow ceiling="rc" disabledChannels={[]} overridden onFollow={noop} onReset={noop} />
    </div>
  )
}

export function Parts() {
  return (
    <div className="panel-versions">
      <InstallPick pick={STABLE} />
      <OnPrinterRow version="1.2.0" channel="stable" sourceLabel="Bespok3d Official" />
      <OnPrinterRow version="0.9.0" />
      <ChannelChips offered={['stable', 'testing', 'experiment']} ceiling="stable" active="all" onSelect={noop} />
    </div>
  )
}
