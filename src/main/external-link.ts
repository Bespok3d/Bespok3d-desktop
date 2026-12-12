// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { shell } from 'electron'
import type { WebContents } from 'electron'

// The OS opens whatever a link names: a file:// path runs a program, a custom scheme starts its app.
// Some links the app shows come from printers and from plugin logs, so only web pages go out.
const WEB_PROTOCOLS = new Set(['http:', 'https:'])
const LINK_REFUSED_CHANNEL = 'shell:link-refused'

// not-web: the app refused the link. open-failed: the computer had nothing to open it with.
export interface LinkRefusal {
  link: string
  reason: 'not-web' | 'open-failed'
}

export function isWebLink(link: unknown): link is string {
  if (typeof link !== 'string' || !URL.canParse(link)) return false

  return WEB_PROTOCOLS.has(new URL(link).protocol)
}

function tellRefusal(page: WebContents, refusal: LinkRefusal): void {
  if (!page.isDestroyed()) page.send(LINK_REFUSED_CHANNEL, refusal)
}

// Never rejects: the page that asked is told instead, so a link that does not open shows the user a
// notice rather than an error no code is there to catch.
export async function openOrReportWebLink(link: unknown, page: WebContents): Promise<void> {
  if (!isWebLink(link)) return tellRefusal(page, { link: String(link), reason: 'not-web' })
  try {
    await shell.openExternal(link)
  } catch (openFailure) {
    console.warn(`Could not open ${link}: ${String(openFailure)}`)
    tellRefusal(page, { link, reason: 'open-failed' })
  }
}
