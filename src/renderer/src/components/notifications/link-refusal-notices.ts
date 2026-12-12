// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A link the app did not open, as a notice, so a press that does nothing still tells the user why.
import type { LinkRefusal } from '../../../../main/external-link'
import type { Notice } from './notices'

export interface RefusedLink {
  refusal: LinkRefusal
  refusedAt: number
}

const BODY_KEY_BY_REASON: Record<LinkRefusal['reason'], string> = {
  'not-allowed': 'notif.link_refused.body.not_allowed',
  'open-failed': 'notif.link_refused.body.open_failed',
}

const LINK_REFUSAL_ID_PREFIX = 'link-refused:'

// Each refusal is its own notice, so dismissing one never hides the next. The id leaves the link out:
// read and dismissed ids are saved, and a link can carry a token.
function linkRefusalNotice({ refusal, refusedAt }: RefusedLink, refusalIndex: number): Notice {
  return {
    id: `${LINK_REFUSAL_ID_PREFIX}${refusedAt}:${refusalIndex}`,
    severity: 'warn',
    titleKey: 'notif.link_refused.title',
    bodyKey: BODY_KEY_BY_REASON[refusal.reason],
    params: { link: refusal.link },
    boldParam: 'link',
    happenedAt: refusedAt,
  }
}

export function linkRefusalNoticeItems(refusedLinks: RefusedLink[]): Notice[] {
  return refusedLinks.map(linkRefusalNotice)
}

// Refusals last one session, so their saved marks are dropped at the next start instead of piling up.
export function isLinkRefusalNoticeId(id: string): boolean {
  return id.startsWith(LINK_REFUSAL_ID_PREFIX)
}
