// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The private scheme that serves an adapter client to its sandbox: one host page and one script,
// nothing else. The page policy forbids every other load, so the client cannot reach the network,
// frames or files even before the session's request filter sees the attempt.
import { protocol, type Session } from 'electron'

export const ADAPTER_SCHEME = 'b3d-adapter'
const CLIENT_HOST = 'client'
export const ADAPTER_PAGE_URL = `${ADAPTER_SCHEME}://${CLIENT_HOST}/index.html`

const PAGE_POLICY = "default-src 'none'; script-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
const HOST_PAGE = '<!doctype html><meta charset="utf-8"><title>adapter</title><script src="client.js"></script>'
const NOT_FOUND_STATUS = 404

// Standard only, for relative URLs and an origin that 'self' can name. No secure context, fetch
// support or policy bypass: the client gets the fewest powers a page can have.
export function registerAdapterScheme(): void {
  protocol.registerSchemesAsPrivileged([{ scheme: ADAPTER_SCHEME, privileges: { standard: true } }])
}

export function isAdapterUrl(url: string): boolean {
  return url.startsWith(`${ADAPTER_SCHEME}:`)
}

function servedFile(body: string, contentType: string): Response {
  return new Response(body, { headers: { 'content-type': contentType, 'content-security-policy': PAGE_POLICY } })
}

export function clientResponse(requestUrl: string, clientSource: string): Response {
  const { host, pathname } = new URL(requestUrl)
  if (host !== CLIENT_HOST) return new Response(null, { status: NOT_FOUND_STATUS })
  if (pathname === '/index.html') return servedFile(HOST_PAGE, 'text/html; charset=utf-8')
  if (pathname === '/client.js') return servedFile(clientSource, 'text/javascript; charset=utf-8')

  return new Response(null, { status: NOT_FOUND_STATUS })
}

export function serveClient(lockedSession: Session, clientSource: string): void {
  lockedSession.protocol.handle(ADAPTER_SCHEME, (request) => clientResponse(request.url, clientSource))
}
