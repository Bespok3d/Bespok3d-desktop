// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A fresh in-memory session per job, so nothing one client stores or caches outlives it or reaches
// another job or the app's own window.
import { randomUUID } from 'crypto'

import { session, type Session } from 'electron'

import { isAdapterUrl, serveClient } from './scheme'

// A proxy nobody listens on, with loopback included, so any request that slips past the filter
// still goes nowhere.
const DEAD_PROXY = { mode: 'fixed_servers', proxyRules: 'http://127.0.0.1:1', proxyBypassRules: '<-loopback>' } as const

function denyEveryPermission(lockedSession: Session): void {
  lockedSession.setPermissionRequestHandler((_contents, _permission, answer) => answer(false))
  lockedSession.setPermissionCheckHandler(() => false)
  lockedSession.setDevicePermissionHandler(() => false)
}

export async function createLockedSession(clientSource: string): Promise<Session> {
  const lockedSession = session.fromPartition(`adapter-sandbox-${randomUUID()}`, { cache: false })
  lockedSession.webRequest.onBeforeRequest((details, answer) => answer({ cancel: !isAdapterUrl(details.url) }))
  denyEveryPermission(lockedSession)
  lockedSession.on('will-download', (event) => event.preventDefault())
  serveClient(lockedSession, clientSource)
  await lockedSession.setProxy(DEAD_PROXY)

  return lockedSession
}
