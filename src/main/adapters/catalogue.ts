// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// What the app knows about each adapter without running any of it: the description its proved package
// carries. Filled at startup from the copies this computer holds and updated each time a copy is
// proved, so the screens read it synchronously. An adapter the list dropped and nobody uses leaves it.
import type { AdapterStepInfo } from '@bespok3d/contract/adapter-sdk'
import type { AdapterDefaults, AdapterDiscoveryRule, AdapterEnvVar } from '@bespok3d/contract/adapter-sdk'
import type { OpenedAdapter } from './adapter-package'
import { adapterOfferFor } from './offers'
import type { AdapterOffer } from './offers'

// The renderer-facing view of one adapter. This is the wire shape serializeAdapter produces and the
// printers.adapterGet/adaptersList IPC returns, so the renderer reads it through one type instead of a
// hand-mirrored copy.
export interface AdapterInfo {
  id: string
  title: string
  vendor: string
  version: string
  // The device-side (jinni) version the adapter package installs.
  jinniVersion?: string
  // The package the jinni ships as, the key the daemon names its installed jinni fingerprint under.
  jinniPackage: string
  // The fingerprint of the adapter package that carries the jinni above. A printer on the same jinni
  // version but a different fingerprint is offered the rebuild.
  jinniFingerprint?: string
  // How long this printer takes to come back after a restart. The screens that make the user wait
  // read it from here, so no number about a printer lives in the app.
  restartSeconds: number
  description: string
  // A data: URL, the only image source the renderer CSP allows (img-src 'self' data:).
  icon?: string
  defaults: AdapterDefaults
  envVars: AdapterEnvVar[]
  enrollSteps: AdapterStepInfo[]
  // How the scan recognizes this adapter's printers, from the adapter's own manifest.
  discovery: readonly AdapterDiscoveryRule[]
  // What the official list offers the user for this adapter, until they act on it.
  offer?: AdapterOffer
}

// The app writes one file on the printer itself (the access list), so it needs the workspace path;
// the renderer never does.
export interface CatalogueAdapter extends AdapterInfo {
  workspaceRoot: string
}

const CATALOGUE = new Map<string, CatalogueAdapter>()

export function rememberAdapter(opened: OpenedAdapter): void {
  CATALOGUE.set(opened.id, catalogueEntryOf(opened))
}

export function getAdapter(adapterId: string): CatalogueAdapter | undefined {
  return CATALOGUE.get(adapterId)
}

export function forgetAdapter(adapterId: string): void {
  CATALOGUE.delete(adapterId)
}

export function listAdapters(): CatalogueAdapter[] {
  return [...CATALOGUE.values()]
}

export function serializeAdapter(adapter: CatalogueAdapter | undefined): AdapterInfo | null {
  if (!adapter) return null
  const { workspaceRoot: _workspaceRoot, ...adapterInfo } = adapter
  const offer = adapterOfferFor(adapter.id)

  return offer ? { ...adapterInfo, offer } : adapterInfo
}

function catalogueEntryOf(opened: OpenedAdapter): CatalogueAdapter {
  const metadata = opened.metadata

  return {
    id: opened.id,
    title: opened.title,
    vendor: metadata.vendor,
    version: opened.version,
    jinniVersion: metadata.jinniVersion,
    jinniPackage: metadata.jinniPackage,
    jinniFingerprint: opened.fingerprint,
    restartSeconds: metadata.restartSeconds,
    description: metadata.description,
    icon: metadata.icon,
    defaults: metadata.defaults,
    envVars: metadata.envVars,
    enrollSteps: metadata.enrollSteps.flatMap((stepId) => metadata.steps.filter((step) => step.id === stepId)),
    discovery: opened.discovery,
    workspaceRoot: metadata.workspaceRoot,
  }
}
