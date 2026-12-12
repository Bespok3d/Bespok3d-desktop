// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// What the official list offers for each adapter the user holds, as notices. The user has the final
// say, so an update or a rollback is a button they press; none of these can be dismissed, and each goes
// away when the user acts or the list no longer differs from the copy they hold. A press that fails
// adds its own notice, which the user may dismiss: the offer stays up for another press.
import type { Notice, NoticeAction } from './notices'

type AdapterOffer = NonNullable<AdapterInfo['offer']>
type OfferNoticeShape = Pick<Notice, 'severity' | 'titleKey' | 'bodyKey' | 'action'>

function applyAction(adapterId: string, labelKey: string): NoticeAction {
  return { kind: 'apply-adapter-offer', adapterId, labelKey }
}

function updateNotice(adapter: AdapterInfo, offer: Extract<AdapterOffer, { kind: 'update' }>): OfferNoticeShape {
  return {
    severity: offer.pulledReason ? 'warn' : 'info',
    titleKey: 'notif.adapter_update.title',
    bodyKey: offer.pulledReason ? 'notif.adapter_update.pulled_body' : 'notif.adapter_update.body',
    action: applyAction(adapter.id, 'notif.adapter_update.action'),
  }
}

function rollbackNotice(adapter: AdapterInfo, offer: Extract<AdapterOffer, { kind: 'rollback' }>): OfferNoticeShape {
  return {
    severity: 'warn',
    titleKey: 'notif.adapter_rollback.title',
    bodyKey: offer.pulledReason ? 'notif.adapter_rollback.reason_body' : 'notif.adapter_rollback.body',
    action: applyAction(adapter.id, 'notif.adapter_rollback.action'),
  }
}

function pulledNotice(offer: Extract<AdapterOffer, { kind: 'pulled' }>): OfferNoticeShape {
  return {
    severity: 'warn',
    titleKey: 'notif.adapter_pulled.title',
    bodyKey: offer.pulledReason ? 'notif.adapter_pulled.reason_body' : 'notif.adapter_pulled.body',
  }
}

function noticeForOffer(adapter: AdapterInfo, offer: AdapterOffer): OfferNoticeShape {
  if (offer.kind === 'update') return updateNotice(adapter, offer)
  if (offer.kind === 'rollback') return rollbackNotice(adapter, offer)

  return pulledNotice(offer)
}

// The id names the version on offer and whether the held copy was pulled, so a new offer, or a pull
// of the copy the user holds, is a new notice, read or not.
function offerNoticeId(adapter: AdapterInfo, offer: AdapterOffer): string {
  const offered = offer.kind === 'pulled' ? adapter.version : offer.version
  const pulledMark = offer.pulledReason && offer.kind === 'update' ? ':pulled' : ''

  return `adapter-offer:${adapter.id}:${offer.kind}:${offered}${pulledMark}`
}

// The body text closes the reason with its own period, and publishers write the reason as a sentence.
function reasonInSentence(pulledReason: string | undefined): string {
  return (pulledReason ?? '').trim().replace(/\.+$/, '')
}

function offerParams(adapter: AdapterInfo, offer: AdapterOffer): Record<string, string> {
  const params = { name: adapter.title, installed: adapter.version, reason: reasonInSentence(offer.pulledReason) }

  return offer.kind === 'pulled' ? params : { ...params, version: offer.version }
}

function adapterNotice(adapter: AdapterInfo, offer: AdapterOffer): Notice {
  const bold = offer.pulledReason ? { boldParam: 'reason' } : {}

  return {
    id: offerNoticeId(adapter, offer),
    ...noticeForOffer(adapter, offer),
    params: offerParams(adapter, offer),
    ...bold,
    persistent: true,
  }
}

// Each failed press is its own notice, so dismissing one never hides the next failure.
function applyFailedNotice(adapter: AdapterInfo, failedAt: number): Notice {
  return {
    id: `adapter-apply-failed:${adapter.id}:${failedAt}`,
    severity: 'error',
    titleKey: 'notif.adapter_apply_failed.title',
    bodyKey: 'notif.adapter_apply_failed.body',
    params: { name: adapter.title, installed: adapter.version },
    happenedAt: failedAt,
  }
}

function adapterNoticesFor(adapter: AdapterInfo, failedAt: number | undefined): Notice[] {
  const offerNotices = adapter.offer ? [adapterNotice(adapter, adapter.offer)] : []

  return failedAt === undefined ? offerNotices : [...offerNotices, applyFailedNotice(adapter, failedAt)]
}

// failedApplies maps an adapter id to when the user's last press for it failed.
export function adapterNoticeItems(adapters: AdapterInfo[], failedApplies: Record<string, number> = {}): Notice[] {
  return adapters.flatMap((adapter) => adapterNoticesFor(adapter, failedApplies[adapter.id]))
}
