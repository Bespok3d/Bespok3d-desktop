// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The one SSH session a job may use. waitBack replaces it with a fresh one after a reboot; close
// ends it and stops any wait still polling.
import type { SshSession } from '../ssh'

import { lostConnectionError } from './lost-connection'
import type { PrinterIdentity } from './printer-identity'
import { waitForPrinter, type WaitBackDeps } from './wait-back'

export type PrinterLinkDeps = Omit<WaitBackDeps, 'isCancelled'>

export class PrinterLink {
  private session: SshSession
  private closed = false
  private pendingWait: Promise<{ ip: string }> | null = null
  private readonly identity: PrinterIdentity
  private readonly waitBackDeps: WaitBackDeps

  constructor(session: SshSession, identity: PrinterIdentity, deps: PrinterLinkDeps) {
    this.session = session
    this.identity = identity
    this.waitBackDeps = { ...deps, isCancelled: () => this.closed }
  }

  current(): SshSession {
    return this.session
  }

  // Calls made while a wait runs join it, so one fresh session replaces the old one, not several.
  waitBack(): Promise<{ ip: string }> {
    if (this.pendingWait !== null) return this.pendingWait
    this.pendingWait = this.waitAndSwap().finally(() => {
      this.pendingWait = null
    })

    return this.pendingWait
  }

  close(): void {
    if (this.closed) return
    this.closed = true
    this.session.close()
  }

  private async waitAndSwap(): Promise<{ ip: string }> {
    const freshSession = await waitForPrinter(this.waitBackDeps, this.session.host, this.identity)
    if (this.closed) {
      freshSession.close()
      throw lostConnectionError()
    }
    this.session.close()
    this.session = freshSession

    return { ip: freshSession.host }
  }
}
