// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { shell } from 'electron'

// The OS opens whatever a link names: a file:// path runs a program, a custom scheme starts its app.
// Some links the app shows come from printers and from plugin logs, so only web pages go out.
const WEB_PROTOCOLS = new Set(['http:', 'https:'])

export function isWebLink(link: unknown): link is string {
  if (typeof link !== 'string' || !URL.canParse(link)) return false

  return WEB_PROTOCOLS.has(new URL(link).protocol)
}

export function openWebLink(link: unknown): Promise<void> {
  if (!isWebLink(link)) return Promise.reject(new Error(`Refused to open ${String(link)}: only http and https links leave the app`))

  return shell.openExternal(link)
}
