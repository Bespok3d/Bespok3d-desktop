// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react'
import { PluginCard } from './PluginCard'
import { makePlugin } from '../../../../test/fixtures'

export default { title: 'Store / Browse / PluginCard' }

function noop() {}

function Frame({ children }: { children: ReactNode }) {
  return <div className="plugin-grid" data-layout="grid" style={{ maxWidth: 340 }}>{children}</div>
}

const PLUGIN = makePlugin({ tagline: 'Track the active spool by RFID or manual pick' })

export function NotInstalled() {
  return (
    <Frame>
      <PluginCard plugin={PLUGIN} displayVersion="1.2.0" displayChannel="stable" layout="grid" showCategory onOpen={noop} onInstall={noop} onUpdate={noop} onShowError={noop} installed={false} hasUpdate={false} />
    </Frame>
  )
}

export function Installed() {
  return (
    <Frame>
      <PluginCard plugin={PLUGIN} displayVersion="1.2.0" displayChannel="stable" layout="grid" showCategory onOpen={noop} onInstall={noop} onUpdate={noop} onShowError={noop} installed hasUpdate={false} installedChannel="stable" />
    </Frame>
  )
}

export function UpdateAvailable() {
  return (
    <Frame>
      <PluginCard plugin={PLUGIN} displayVersion="1.2.0" displayChannel="stable" layout="grid" showCategory onOpen={noop} onInstall={noop} onUpdate={noop} onShowError={noop} installed hasUpdate installedVersion="1.1.0" installedChannel="stable" />
    </Frame>
  )
}

export function Deactivated() {
  return (
    <Frame>
      <PluginCard plugin={PLUGIN} displayVersion="1.2.0" displayChannel="stable" layout="grid" showCategory onOpen={noop} onInstall={noop} onUpdate={noop} onShowError={noop} installed deactivated hasUpdate={false} />
    </Frame>
  )
}

export function Queued() {
  return (
    <Frame>
      <PluginCard plugin={PLUGIN} displayVersion="1.2.0" displayChannel="stable" layout="grid" showCategory onOpen={noop} onInstall={noop} onUpdate={noop} onShowError={noop} installed={false} hasUpdate={false} queued />
    </Frame>
  )
}

export function AutoUpdate() {
  return (
    <Frame>
      <PluginCard plugin={PLUGIN} displayVersion="1.2.0" displayChannel="stable" layout="grid" showCategory onOpen={noop} onInstall={noop} onUpdate={noop} onShowError={noop} installed hasUpdate={false} autoUpdate />
    </Frame>
  )
}

export function WithDependencies() {
  return (
    <Frame>
      <PluginCard plugin={PLUGIN} displayVersion="1.2.0" displayChannel="stable" layout="grid" showCategory onOpen={noop} onInstall={noop} onUpdate={noop} onShowError={noop} installed={false} hasUpdate={false} depTitles={["Spoolman helper", "Camera"]} />
    </Frame>
  )
}

export function Uploading() {
  return (
    <Frame>
      <PluginCard plugin={PLUGIN} displayVersion="1.2.0" displayChannel="stable" layout="grid" showCategory onOpen={noop} onInstall={noop} onUpdate={noop} onShowError={noop} installed={false} hasUpdate={false} ops={{ phase: "working", stepLabel: "Uploading" }} uploadPercent={42} />
    </Frame>
  )
}

export function InstallingAfterUpload() {
  return (
    <Frame>
      <PluginCard plugin={PLUGIN} displayVersion="1.2.0" displayChannel="stable" layout="grid" showCategory onOpen={noop} onInstall={noop} onUpdate={noop} onShowError={noop} installed={false} hasUpdate={false} ops={{ phase: "working", stepLabel: "Installing" }} />
    </Frame>
  )
}

export function AwaitingSettings() {
  return (
    <Frame>
      <PluginCard plugin={PLUGIN} displayVersion="1.2.0" displayChannel="stable" layout="grid" showCategory onOpen={noop} onInstall={noop} onUpdate={noop} onShowError={noop} installed={false} hasUpdate={false} awaitingSettings />
    </Frame>
  )
}

export function Failed() {
  return (
    <Frame>
      <PluginCard plugin={PLUGIN} displayVersion="1.2.0" displayChannel="stable" layout="grid" showCategory onOpen={noop} onInstall={noop} onUpdate={noop} onShowError={noop} installed={false} hasUpdate={false} ops={{ phase: "error", stepLabel: "" }} />
    </Frame>
  )
}

export function JustInstalled() {
  return (
    <Frame>
      <PluginCard plugin={PLUGIN} displayVersion="1.2.0" displayChannel="stable" layout="grid" showCategory onOpen={noop} onInstall={noop} onUpdate={noop} onShowError={noop} installed hasUpdate={false} justInstalled />
    </Frame>
  )
}

export function LocalCopy() {
  return (
    <Frame>
      <PluginCard plugin={PLUGIN} displayVersion="1.2.0" displayChannel="stable" layout="grid" showCategory onOpen={noop} onInstall={noop} onUpdate={noop} onShowError={noop} installed hasUpdate={false} displaySource="Local file" />
    </Frame>
  )
}

export function ListLayout() {
  return (
    <Frame>
      <PluginCard plugin={PLUGIN} displayVersion="1.2.0" displayChannel="stable" layout="list" showCategory onOpen={noop} onInstall={noop} onUpdate={noop} onShowError={noop} installed={false} hasUpdate={false} />
    </Frame>
  )
}

export function Selecting() {
  return (
    <Frame>
      <PluginCard plugin={PLUGIN} displayVersion="1.2.0" displayChannel="stable" layout="grid" showCategory onOpen={noop} onInstall={noop} onUpdate={noop} onShowError={noop} installed={false} hasUpdate={false} selecting selectable selected={false} />
    </Frame>
  )
}
