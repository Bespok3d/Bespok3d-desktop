// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { shell } from 'electron'
import type { WebContents } from 'electron'

// The OS opens whatever a link names: a file:// path runs a program, a custom scheme starts its app.
// Some links the app shows come from printers and from plugin logs, so only web pages go out, and
// mail links, which only start a new mail in the user's mail app.
const OPENABLE_PROTOCOLS = new Set(['http:', 'https:', 'mailto:'])
// The fields of a mail link (RFC 6068). Some mail apps also take a field that attaches a file from
// the computer, which would let a link send the user's files away.
const MAIL_FIELDS = new Set(['to', 'cc', 'bcc', 'subject', 'body', 'in-reply-to'])
const LINK_REFUSED_CHANNEL = 'shell:link-refused'

// not-allowed: the app refused the link. open-failed: the computer had nothing to open it with.
export interface LinkRefusal {
  link: string
  reason: 'not-allowed' | 'open-failed'
}

function parsedLink(link: unknown): URL | null {
  if (typeof link !== 'string' || !URL.canParse(link)) return null

  return new URL(link)
}

function hasOnlyMailFields(mailLink: URL): boolean {
  return [...mailLink.searchParams.keys()].every((field) => MAIL_FIELDS.has(field.toLowerCase()))
}

export function isOpenableLink(link: unknown): link is string {
  const linkUrl = parsedLink(link)
  if (!linkUrl || !OPENABLE_PROTOCOLS.has(linkUrl.protocol)) return false

  return linkUrl.protocol !== 'mailto:' || hasOnlyMailFields(linkUrl)
}

// The built app page is itself a file, so a relative link in a text it shows comes here as a file://
// link on this computer. It opens nothing, and is no news worth a notice. A file link that names
// another computer is a network share, which is refused with a notice like any other.
function isLocalFileLink(link: unknown): boolean {
  const linkUrl = parsedLink(link)

  return linkUrl?.protocol === 'file:' && linkUrl.hostname === ''
}

function tellRefusal(page: WebContents, refusal: LinkRefusal): void {
  if (!page.isDestroyed()) page.send(LINK_REFUSED_CHANNEL, refusal)
}

// Never rejects: the page that asked is told instead, so a link that does not open shows the user a
// notice rather than an error no code is there to catch.
export async function openOrReportLink(link: unknown, page: WebContents): Promise<void> {
  if (isLocalFileLink(link)) return
  if (!isOpenableLink(link)) return tellRefusal(page, { link: String(link), reason: 'not-allowed' })
  try {
    await shell.openExternal(link)
  } catch (openFailure) {
    console.warn(`Could not open ${link}: ${String(openFailure)}`)
    tellRefusal(page, { link, reason: 'open-failed' })
  }
}
